import "server-only";

import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";

import {
  db,
  member,
  orgImports,
  orgPeople,
  orgUnits,
  user,
  type OrgImportSummary,
} from "@tryjobs/db";

import { requirePermission } from "@/features/workspaces/permissions-server";

import { trailsFor } from "./job-unit";
import type { OrgUnitKind } from "./snapshot";
import { escapeLike, unitSearchSql } from "./unit-search";

/**
 * Reads for the org chart. Every function requires `members:read` itself, so
 * the page guard is never the only check. The chart is workspace-wide: it shows
 * who reports to whom, not candidate or job data, so role scope does not apply.
 */

export type OrgPersonCard = {
  id: string;
  externalId: string;
  name: string;
  jobTitle: string | null;
  unitId: string | null;
  unitName: string | null;
  /** Active people who report directly to this person. */
  reportCount: number;
};

export type OrgUnitRow = {
  id: string;
  externalId: string;
  name: string;
  kind: OrgUnitKind;
  /** Active people in this unit and every unit below it. */
  headcount: number;
  /** Active units directly below this one. */
  childCount: number;
};

/** Lists longer than this are cut; the page says how many there are in all. */
export const ORG_LIST_LIMIT = 300;
export const ORG_SEARCH_LIMIT = 50;
/** Units listed under a unit. A company can have hundreds of branches: past this, search. */
export const ORG_UNIT_LIST_LIMIT = 100;
/** How far up a reporting line is followed. A loop cannot get past a load, but a cap costs nothing. */
const MAX_CHAIN = 40;

const personColumns = {
  id: orgPeople.id,
  externalId: orgPeople.externalId,
  name: orgPeople.name,
  jobTitle: orgPeople.jobTitle,
  unitId: orgPeople.unitId,
  unitName: orgUnits.name,
  managerId: orgPeople.managerId,
} as const;

type PersonRow = Omit<OrgPersonCard, "reportCount"> & { managerId: string | null };

const toCard = (row: PersonRow, reportCount: number): OrgPersonCard => ({
  id: row.id,
  externalId: row.externalId,
  name: row.name,
  jobTitle: row.jobTitle,
  unitId: row.unitId,
  unitName: row.unitName,
  reportCount,
});

async function withReportCounts(
  workspaceId: string,
  rows: readonly PersonRow[],
): Promise<OrgPersonCard[]> {
  if (rows.length === 0) return [];
  const counts = await db
    .select({ managerId: orgPeople.managerId, total: count() })
    .from(orgPeople)
    .where(
      and(
        eq(orgPeople.workspaceId, workspaceId),
        eq(orgPeople.active, true),
        inArray(
          orgPeople.managerId,
          rows.map((row) => row.id),
        ),
      ),
    )
    .groupBy(orgPeople.managerId);
  const byManager = new Map(counts.map((row) => [row.managerId, row.total]));
  return rows.map((row) => toCard(row, byManager.get(row.id) ?? 0));
}

export type OrgChartOverview = {
  people: number;
  units: number;
  lastImport: {
    createdAt: Date;
    source: string | null;
    actorName: string | null;
    summary: OrgImportSummary;
  } | null;
};

export async function getOrgChartOverview(): Promise<OrgChartOverview> {
  const { organization } = await requirePermission("members:read");
  const workspaceId = organization.id;
  const [[people], [units], [lastImport]] = await Promise.all([
    db
      .select({ total: count() })
      .from(orgPeople)
      .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.active, true))),
    db
      .select({ total: count() })
      .from(orgUnits)
      .where(and(eq(orgUnits.workspaceId, workspaceId), eq(orgUnits.active, true))),
    db
      .select({
        createdAt: orgImports.createdAt,
        source: orgImports.source,
        actorName: user.name,
        summary: orgImports.summary,
      })
      .from(orgImports)
      .leftJoin(user, eq(user.id, orgImports.actorId))
      .where(eq(orgImports.workspaceId, workspaceId))
      .orderBy(desc(orgImports.createdAt))
      .limit(1),
  ]);
  return {
    people: people?.total ?? 0,
    units: units?.total ?? 0,
    lastImport: lastImport ?? null,
  };
}

export type OrgPeopleRoots = {
  /** People with no manager who have at least one report: the tops of the chart. */
  leaders: OrgPersonCard[];
  /** People with no manager and no reports: on the chart, attached to nobody. */
  unattached: OrgPersonCard[];
  unattachedTotal: number;
};

export async function getOrgPeopleRoots(): Promise<OrgPeopleRoots> {
  const { organization } = await requirePermission("members:read");
  const workspaceId = organization.id;
  const hasReports = sql`exists (select 1 from ${orgPeople} as report where report.manager_id = ${orgPeople.id} and report.active)`;
  const rootWhere = and(
    eq(orgPeople.workspaceId, workspaceId),
    eq(orgPeople.active, true),
    isNull(orgPeople.managerId),
  );
  const [leaders, unattached, [unattachedTotal]] = await Promise.all([
    db
      .select(personColumns)
      .from(orgPeople)
      .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
      .where(and(rootWhere, hasReports))
      .orderBy(asc(orgPeople.name))
      .limit(ORG_LIST_LIMIT),
    db
      .select(personColumns)
      .from(orgPeople)
      .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
      .where(and(rootWhere, sql`not ${hasReports}`))
      .orderBy(asc(orgPeople.name))
      .limit(ORG_SEARCH_LIMIT),
    db
      .select({ total: count() })
      .from(orgPeople)
      .where(and(rootWhere, sql`not ${hasReports}`)),
  ]);
  return {
    leaders: await withReportCounts(workspaceId, leaders),
    unattached: unattached.map((row) => toCard(row, 0)),
    unattachedTotal: unattachedTotal?.total ?? 0,
  };
}

export type OrgLinkedMember = { id: string; name: string; email: string };

export type OrgPersonFocus = {
  person: OrgPersonCard;
  /** The workspace member this person signs in as, if any. */
  member: OrgLinkedMember | null;
  /** Reporting line above the person, top of the company first. */
  chain: OrgPersonCard[];
  reports: OrgPersonCard[];
  reportsTotal: number;
};

export async function getOrgPersonFocus(personId: string): Promise<OrgPersonFocus | null> {
  const { organization } = await requirePermission("members:read");
  const workspaceId = organization.id;

  const loadPerson = async (id: string): Promise<PersonRow | null> => {
    const [row] = await db
      .select(personColumns)
      .from(orgPeople)
      .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
      .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.id, id)))
      .limit(1);
    return row ?? null;
  };

  const person = await loadPerson(personId);
  if (!person) return null;

  const above: PersonRow[] = [];
  const seen = new Set([person.id]);
  let managerId = person.managerId;
  while (managerId && !seen.has(managerId) && above.length < MAX_CHAIN) {
    const manager = await loadPerson(managerId);
    if (!manager) break;
    seen.add(manager.id);
    above.unshift(manager);
    managerId = manager.managerId;
  }

  const reportsWhere = and(
    eq(orgPeople.workspaceId, workspaceId),
    eq(orgPeople.active, true),
    eq(orgPeople.managerId, person.id),
  );
  const [reports, [reportsTotal], [linkedMember]] = await Promise.all([
    db
      .select(personColumns)
      .from(orgPeople)
      .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
      .where(reportsWhere)
      .orderBy(asc(orgPeople.name))
      .limit(ORG_LIST_LIMIT),
    db.select({ total: count() }).from(orgPeople).where(reportsWhere),
    db
      .select({ id: member.id, name: user.name, email: user.email })
      .from(orgPeople)
      .innerJoin(member, eq(member.id, orgPeople.memberId))
      .innerJoin(user, eq(user.id, member.userId))
      .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.id, person.id)))
      .limit(1),
  ]);

  const [focusCard, chain, reportCards] = await Promise.all([
    withReportCounts(workspaceId, [person]),
    withReportCounts(workspaceId, above),
    withReportCounts(workspaceId, reports),
  ]);
  return {
    person: focusCard[0]!,
    member: linkedMember ?? null,
    chain,
    reports: reportCards,
    reportsTotal: reportsTotal?.total ?? 0,
  };
}

export type OrgLinkableMember = OrgLinkedMember & {
  /** Already linked to someone on the chart: picking them moves nothing, it is refused. */
  linked: boolean;
};

/** Workspace members a person can be linked to. For people who can edit members. */
export async function listOrgLinkableMembers(): Promise<OrgLinkableMember[]> {
  const { organization } = await requirePermission("members:edit");
  const rows = await db
    .select({
      id: member.id,
      name: user.name,
      email: user.email,
      personId: orgPeople.id,
    })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .leftJoin(
      orgPeople,
      and(eq(orgPeople.memberId, member.id), eq(orgPeople.workspaceId, organization.id)),
    )
    .where(and(eq(member.organizationId, organization.id), eq(member.status, "active")))
    .orderBy(asc(user.name));
  return rows.map(({ personId, ...row }) => ({ ...row, linked: personId !== null }));
}

function likePattern(query: string): string {
  return `%${escapeLike(query)}%`;
}

/** Find active people by name, employee number or job title. */
export async function searchOrgPeople(query: string): Promise<OrgPersonCard[]> {
  const { organization } = await requirePermission("members:read");
  const workspaceId = organization.id;
  const term = query.trim().slice(0, 100);
  if (term.length < 2) return [];
  const pattern = likePattern(term);
  const rows = await db
    .select(personColumns)
    .from(orgPeople)
    .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
    .where(
      and(
        eq(orgPeople.workspaceId, workspaceId),
        eq(orgPeople.active, true),
        or(
          ilike(orgPeople.name, pattern),
          ilike(orgPeople.externalId, pattern),
          ilike(orgPeople.jobTitle, pattern),
        ),
      ),
    )
    .orderBy(asc(orgPeople.name))
    .limit(ORG_SEARCH_LIMIT);
  return withReportCounts(workspaceId, rows);
}

/** Active headcount of every unit's subtree, from one pass over the people. */
async function subtreeHeadcounts(workspaceId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ path: orgUnits.path, total: count() })
    .from(orgPeople)
    .innerJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
    .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.active, true)))
    .groupBy(orgUnits.id, orgUnits.path);
  const totals = new Map<string, number>();
  for (const row of rows) {
    for (const unitId of row.path.split("/")) {
      if (unitId) totals.set(unitId, (totals.get(unitId) ?? 0) + row.total);
    }
  }
  return totals;
}

export type OrgUnitSearchRow = OrgUnitRow & {
  /** Names of the units above, top first: tells two "Sales" apart. */
  trail: string[];
};

/** Find active units by name or code, anywhere on the chart. */
export async function searchOrgUnits(query: string): Promise<OrgUnitSearchRow[]> {
  const { organization } = await requirePermission("members:read");
  const workspaceId = organization.id;
  const term = query.trim().slice(0, 100);
  if (term.length < 2) return [];
  const match = unitSearchSql(term);
  const rows = await db
    .select({
      id: orgUnits.id,
      externalId: orgUnits.externalId,
      name: orgUnits.name,
      kind: orgUnits.kind,
      path: orgUnits.path,
    })
    .from(orgUnits)
    .where(
      and(eq(orgUnits.workspaceId, workspaceId), eq(orgUnits.active, true), match.where),
    )
    .orderBy(...match.orderBy)
    .limit(ORG_SEARCH_LIMIT);
  if (rows.length === 0) return [];

  const [trails, headcounts, childCounts] = await Promise.all([
    trailsFor(workspaceId, rows),
    subtreeHeadcounts(workspaceId),
    db
      .select({ parentId: orgUnits.parentId, total: count() })
      .from(orgUnits)
      .where(
        and(
          eq(orgUnits.workspaceId, workspaceId),
          eq(orgUnits.active, true),
          inArray(
            orgUnits.parentId,
            rows.map((row) => row.id),
          ),
        ),
      )
      .groupBy(orgUnits.parentId),
  ]);
  const childCountByParent = new Map(childCounts.map((row) => [row.parentId, row.total]));
  return rows.map((row) => ({
    id: row.id,
    externalId: row.externalId,
    name: row.name,
    kind: row.kind as OrgUnitKind,
    headcount: headcounts.get(row.id) ?? 0,
    childCount: childCountByParent.get(row.id) ?? 0,
    trail: trails.get(row.id) ?? [],
  }));
}

export type OrgUnitFocus = {
  /** Null at the top level, where `children` are the companies. */
  unit: (OrgUnitRow & { active: boolean }) | null;
  /** Units above, top first. */
  trail: { id: string; name: string }[];
  children: OrgUnitRow[];
  childrenTotal: number;
  /** People placed directly in this unit. */
  people: OrgPersonCard[];
  peopleTotal: number;
};

export async function getOrgUnitFocus(unitId: string | null): Promise<OrgUnitFocus | null> {
  const { organization } = await requirePermission("members:read");
  const workspaceId = organization.id;

  const unitColumns = {
    id: orgUnits.id,
    externalId: orgUnits.externalId,
    name: orgUnits.name,
    kind: orgUnits.kind,
    path: orgUnits.path,
    active: orgUnits.active,
  } as const;

  type UnitRecord = {
    id: string;
    externalId: string;
    name: string;
    kind: string;
    path: string;
    active: boolean;
  };
  let unit: UnitRecord | null = null;
  if (unitId) {
    const [row] = await db
      .select(unitColumns)
      .from(orgUnits)
      .where(and(eq(orgUnits.workspaceId, workspaceId), eq(orgUnits.id, unitId)))
      .limit(1);
    if (!row) return null;
    unit = row;
  }

  const childrenWhere = and(
    eq(orgUnits.workspaceId, workspaceId),
    eq(orgUnits.active, true),
    unit ? eq(orgUnits.parentId, unit.id) : isNull(orgUnits.parentId),
  );
  const childCounts = db
    .select({ parentId: orgUnits.parentId, total: count() })
    .from(orgUnits)
    .where(and(eq(orgUnits.workspaceId, workspaceId), eq(orgUnits.active, true)))
    .groupBy(orgUnits.parentId);

  const [children, [childrenTotal], headcounts, childCountRows] = await Promise.all([
    db
      .select(unitColumns)
      .from(orgUnits)
      .where(childrenWhere)
      .orderBy(asc(orgUnits.name))
      .limit(ORG_UNIT_LIST_LIMIT),
    db.select({ total: count() }).from(orgUnits).where(childrenWhere),
    subtreeHeadcounts(workspaceId),
    childCounts,
  ]);
  const childCountByParent = new Map(
    childCountRows.map((row) => [row.parentId, row.total]),
  );
  const toRow = (row: UnitRecord): OrgUnitRow => ({
    id: row.id,
    externalId: row.externalId,
    name: row.name,
    kind: row.kind as OrgUnitKind,
    headcount: headcounts.get(row.id) ?? 0,
    childCount: childCountByParent.get(row.id) ?? 0,
  });

  let trail: { id: string; name: string }[] = [];
  let people: OrgPersonCard[] = [];
  let peopleTotal = 0;
  if (unit) {
    const ancestorIds = unit.path.split("/").filter((id) => id && id !== unit.id);
    if (ancestorIds.length > 0) {
      const ancestors = await db
        .select({ id: orgUnits.id, name: orgUnits.name })
        .from(orgUnits)
        .where(
          and(eq(orgUnits.workspaceId, workspaceId), inArray(orgUnits.id, ancestorIds)),
        );
      const nameById = new Map(ancestors.map((row) => [row.id, row.name]));
      trail = ancestorIds
        .filter((id) => nameById.has(id))
        .map((id) => ({ id, name: nameById.get(id)! }));
    }
    const peopleWhere = and(
      eq(orgPeople.workspaceId, workspaceId),
      eq(orgPeople.active, true),
      eq(orgPeople.unitId, unit.id),
    );
    const [rows, [total]] = await Promise.all([
      db
        .select(personColumns)
        .from(orgPeople)
        .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
        .where(peopleWhere)
        .orderBy(asc(orgPeople.name))
        .limit(ORG_LIST_LIMIT),
      db.select({ total: count() }).from(orgPeople).where(peopleWhere),
    ]);
    people = await withReportCounts(workspaceId, rows);
    peopleTotal = total?.total ?? 0;
  }

  return {
    unit: unit ? { ...toRow(unit), active: unit.active } : null,
    trail,
    children: children.map(toRow),
    childrenTotal: childrenTotal?.total ?? 0,
    people,
    peopleTotal,
  };
}
