import { z } from "zod";

/**
 * The org chart load format: one document with every unit and every person,
 * as the HR system has them today. Ids are the HR system's own keys; `parentId`,
 * `unitId` and `managerId` refer to them. Pure, so the same checks run in the
 * browser preview, the import route and tests.
 */

export const ORG_UNIT_KINDS = ["company", "branch", "department"] as const;
export type OrgUnitKind = (typeof ORG_UNIT_KINDS)[number];

export const ORG_SNAPSHOT_MAX_UNITS = 50_000;
export const ORG_SNAPSHOT_MAX_PEOPLE = 200_000;

const id = z.string().trim().min(1).max(120);
const optionalId = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
  })
  .refine((value) => value === null || value.length <= 120);
const optionalText = (max: number) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => {
      const trimmed = value?.trim();
      return trimmed ? trimmed.slice(0, max) : null;
    });

export const orgSnapshotSchema = z.object({
  source: optionalText(120),
  units: z
    .array(
      z.object({
        id,
        parentId: optionalId,
        name: z.string().trim().min(1).max(300),
        kind: z.enum(ORG_UNIT_KINDS).optional(),
      }),
    )
    .max(ORG_SNAPSHOT_MAX_UNITS),
  people: z
    .array(
      z.object({
        id,
        name: z.string().trim().min(1).max(300),
        jobTitle: optionalText(300),
        email: optionalText(320),
        unitId: optionalId,
        managerId: optionalId,
      }),
    )
    .max(ORG_SNAPSHOT_MAX_PEOPLE),
});

export type OrgSnapshot = z.infer<typeof orgSnapshotSchema>;

/**
 * Things a load repairs instead of refusing. HR data is rarely perfect, and one
 * bad reference should not block the other thousands of rows.
 */
export const ORG_SNAPSHOT_WARNINGS = [
  "unit_parent_not_found",
  "unit_cycle",
  "person_unit_not_found",
  "manager_not_found",
  "manager_is_self",
  "manager_cycle",
] as const;
export type OrgSnapshotWarning = (typeof ORG_SNAPSHOT_WARNINGS)[number];

export type OrgSnapshotError =
  | { code: "invalid"; detail: string }
  | { code: "empty" }
  | { code: "duplicate_unit_id"; detail: string }
  | { code: "duplicate_person_id"; detail: string };

export type PlannedOrgUnit = {
  externalId: string;
  parentExternalId: string | null;
  name: string;
  kind: OrgUnitKind;
};

export type PlannedOrgPerson = {
  externalId: string;
  name: string;
  jobTitle: string | null;
  email: string | null;
  unitExternalId: string | null;
  managerExternalId: string | null;
};

export type OrgSnapshotPlan = {
  source: string | null;
  /** Parents always come before their children. */
  units: PlannedOrgUnit[];
  people: PlannedOrgPerson[];
  warnings: Partial<Record<OrgSnapshotWarning, number>>;
};

export type OrgSnapshotPlanResult =
  | { ok: true; plan: OrgSnapshotPlan }
  | { ok: false; error: OrgSnapshotError };

function firstDuplicate(ids: readonly string[]): string | null {
  const seen = new Set<string>();
  for (const value of ids) {
    if (seen.has(value)) return value;
    seen.add(value);
  }
  return null;
}

/**
 * Detach the link that closes each loop in a parent map, in id order so the
 * result does not depend on the order of the file. Returns how many links were
 * removed.
 */
function breakCycles(parentOf: Map<string, string | null>): number {
  const settled = new Set<string>();
  let removed = 0;
  for (const start of [...parentOf.keys()].sort()) {
    if (settled.has(start)) continue;
    const walk = new Set<string>();
    let current: string | null = start;
    while (current !== null && !settled.has(current)) {
      if (walk.has(current)) {
        // `current` is on a loop. Cut it there: it becomes a root.
        parentOf.set(current, null);
        removed += 1;
        break;
      }
      walk.add(current);
      current = parentOf.get(current) ?? null;
    }
    for (const visited of walk) settled.add(visited);
  }
  return removed;
}

/**
 * Validate a load and repair its references. Duplicate ids are refused, because
 * there is no safe guess for which row wins. A reference to something missing,
 * a person who is their own manager and reporting loops are repaired by dropping
 * that one link, and counted under `warnings`.
 */
export function planOrgSnapshot(input: unknown): OrgSnapshotPlanResult {
  const parsed = orgSnapshotSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.join(".") ?? "";
    return {
      ok: false,
      error: {
        code: "invalid",
        detail: where ? `${where}: ${issue?.message}` : (issue?.message ?? ""),
      },
    };
  }
  const snapshot = parsed.data;
  if (snapshot.units.length === 0 && snapshot.people.length === 0) {
    return { ok: false, error: { code: "empty" } };
  }

  const duplicateUnit = firstDuplicate(snapshot.units.map((unit) => unit.id));
  if (duplicateUnit !== null) {
    return { ok: false, error: { code: "duplicate_unit_id", detail: duplicateUnit } };
  }
  const duplicatePerson = firstDuplicate(snapshot.people.map((person) => person.id));
  if (duplicatePerson !== null) {
    return {
      ok: false,
      error: { code: "duplicate_person_id", detail: duplicatePerson },
    };
  }

  const warnings: Partial<Record<OrgSnapshotWarning, number>> = {};
  const warn = (code: OrgSnapshotWarning, count = 1) => {
    if (count > 0) warnings[code] = (warnings[code] ?? 0) + count;
  };

  // Units: resolve parents, break loops, then order parents first.
  const unitIds = new Set(snapshot.units.map((unit) => unit.id));
  const unitParent = new Map<string, string | null>();
  for (const unit of snapshot.units) {
    let parent = unit.parentId;
    if (parent !== null && (parent === unit.id || !unitIds.has(parent))) {
      warn(parent === unit.id ? "unit_cycle" : "unit_parent_not_found");
      parent = null;
    }
    unitParent.set(unit.id, parent);
  }
  warn("unit_cycle", breakCycles(unitParent));

  const unitDepth = new Map<string, number>();
  const depthOf = (unitId: string): number => {
    const known = unitDepth.get(unitId);
    if (known !== undefined) return known;
    // Loops are gone, so this walk ends. Iterative to survive deep trees.
    const chain: string[] = [];
    let current: string | null = unitId;
    while (current !== null && !unitDepth.has(current)) {
      chain.push(current);
      current = unitParent.get(current) ?? null;
    }
    let depth = current === null ? 0 : unitDepth.get(current)! + 1;
    for (let index = chain.length - 1; index >= 0; index -= 1) {
      unitDepth.set(chain[index]!, depth);
      depth += 1;
    }
    return unitDepth.get(unitId)!;
  };

  const units: PlannedOrgUnit[] = snapshot.units
    .map((unit) => {
      const parentExternalId = unitParent.get(unit.id) ?? null;
      return {
        externalId: unit.id,
        parentExternalId,
        name: unit.name,
        kind: unit.kind ?? (parentExternalId === null ? "company" : "department"),
        depth: depthOf(unit.id),
      };
    })
    .sort(
      (left, right) =>
        left.depth - right.depth || left.externalId.localeCompare(right.externalId),
    )
    .map((unit) => ({
      externalId: unit.externalId,
      parentExternalId: unit.parentExternalId,
      name: unit.name,
      kind: unit.kind,
    }));

  // People: resolve unit and manager, break reporting loops.
  const personIds = new Set(snapshot.people.map((person) => person.id));
  const managerOf = new Map<string, string | null>();
  for (const person of snapshot.people) {
    let manager = person.managerId;
    if (manager !== null && manager === person.id) {
      warn("manager_is_self");
      manager = null;
    } else if (manager !== null && !personIds.has(manager)) {
      warn("manager_not_found");
      manager = null;
    }
    managerOf.set(person.id, manager);
  }
  warn("manager_cycle", breakCycles(managerOf));

  const people: PlannedOrgPerson[] = snapshot.people.map((person) => {
    let unitExternalId = person.unitId;
    if (unitExternalId !== null && !unitIds.has(unitExternalId)) {
      warn("person_unit_not_found");
      unitExternalId = null;
    }
    return {
      externalId: person.id,
      name: person.name,
      jobTitle: person.jobTitle,
      email: person.email ? person.email.toLowerCase() : null,
      unitExternalId,
      managerExternalId: managerOf.get(person.id) ?? null,
    };
  });

  return { ok: true, plan: { source: snapshot.source, units, people, warnings } };
}
