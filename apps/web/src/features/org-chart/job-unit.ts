import "server-only";

import { and, asc, eq, inArray } from "drizzle-orm";

import { db, jobs, orgPeople, orgUnits } from "@tryjobs/db";

import { getRolePolicy, requireJobPermission } from "@/features/workspaces/permissions-server";

import { placesInOwnUnits } from "./placement";

export type OrgUnitOption = {
  id: string;
  name: string;
  externalId: string;
  /** Names of the units above, top first. */
  trail: string[];
};

/** Names of the units above each given unit, read from their paths. */
export async function trailsFor(
  workspaceId: string,
  units: readonly { id: string; path: string }[],
): Promise<Map<string, string[]>> {
  const ancestorIds = new Set<string>();
  for (const unit of units) {
    for (const id of unit.path.split("/")) if (id && id !== unit.id) ancestorIds.add(id);
  }
  const names = new Map<string, string>();
  if (ancestorIds.size > 0) {
    const rows = await db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(
        and(eq(orgUnits.workspaceId, workspaceId), inArray(orgUnits.id, [...ancestorIds])),
      );
    for (const row of rows) names.set(row.id, row.name);
  }
  return new Map(
    units.map((unit) => [
      unit.id,
      unit.path
        .split("/")
        .filter((id) => id && id !== unit.id && names.has(id))
        .map((id) => names.get(id)!),
    ]),
  );
}

/** Whether the workspace has an org chart to place anything on. */
export async function hasOrgUnits(workspaceId: string): Promise<boolean> {
  const [unit] = await db
    .select({ id: orgUnits.id })
    .from(orgUnits)
    .where(and(eq(orgUnits.workspaceId, workspaceId), eq(orgUnits.active, true)))
    .limit(1);
  return Boolean(unit);
}

/** Units with the names above them, by name, on the chart today or not. Callers have checked access to what sits in them. */
export async function getOrgUnitOptions(
  workspaceId: string,
  unitIds: readonly string[],
): Promise<OrgUnitOption[]> {
  if (unitIds.length === 0) return [];
  const rows = await db
    .select({
      id: orgUnits.id,
      name: orgUnits.name,
      externalId: orgUnits.externalId,
      path: orgUnits.path,
    })
    .from(orgUnits)
    .where(and(eq(orgUnits.workspaceId, workspaceId), inArray(orgUnits.id, [...unitIds])))
    .orderBy(asc(orgUnits.name), asc(orgUnits.externalId));
  const trails = await trailsFor(workspaceId, rows);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    externalId: row.externalId,
    trail: trails.get(row.id) ?? [],
  }));
}

export async function getOrgUnitOption(
  workspaceId: string,
  unitId: string | null,
): Promise<OrgUnitOption | null> {
  const [option] = await getOrgUnitOptions(workspaceId, unitId ? [unitId] : []);
  return option ?? null;
}

export type JobOrgUnit = {
  /** False when the workspace has no org chart: the control is not shown at all. */
  hasChart: boolean;
  unit: OrgUnitOption | null;
  /** Whether the caller may take the job out of the chart, when they may edit it. */
  canClear: boolean;
};

/** Where a job sits on the org chart. Follows the caller's access to the job. */
export async function getJobOrgUnit(jobId: string): Promise<JobOrgUnit> {
  const { organization, roleKey } = await requireJobPermission("jobs:view", jobId);
  const [policy, hasChart, [job]] = await Promise.all([
    getRolePolicy(organization.id, roleKey),
    hasOrgUnits(organization.id),
    db
      .select({ orgUnitId: jobs.orgUnitId })
      .from(jobs)
      .where(and(eq(jobs.workspaceId, organization.id), eq(jobs.id, jobId)))
      .limit(1),
  ]);
  const unit = await getOrgUnitOption(organization.id, job?.orgUnitId ?? null);
  return {
    hasChart: hasChart || unit !== null,
    unit,
    canClear: !placesInOwnUnits(policy),
  };
}

/**
 * The person a job replaces, by name. For the job's own page: whoever can open
 * the job is meant to know whom it replaces, so no org-chart reach applies.
 * Callers have already checked access to the job.
 */
export async function getJobReplacedPerson(
  workspaceId: string,
  personId: string | null,
): Promise<{ name: string; externalId: string } | null> {
  if (!personId) return null;
  const [person] = await db
    .select({ name: orgPeople.name, externalId: orgPeople.externalId })
    .from(orgPeople)
    .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.id, personId)))
    .limit(1);
  return person ?? null;
}
