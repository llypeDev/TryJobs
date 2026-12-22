import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db, jobs, orgPeople, orgUnits } from "@tryjobs/db";

import { requireJobPermission } from "@/features/workspaces/permissions-server";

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

export type JobOrgUnit = {
  /** False when the workspace has no org chart: the control is not shown at all. */
  hasChart: boolean;
  unit: OrgUnitOption | null;
};

/** Where a job sits on the org chart. Follows the caller's access to the job. */
export async function getJobOrgUnit(jobId: string): Promise<JobOrgUnit> {
  const { organization } = await requireJobPermission("jobs:view", jobId);
  const [[anyUnit], [row]] = await Promise.all([
    db
      .select({ id: orgUnits.id })
      .from(orgUnits)
      .where(and(eq(orgUnits.workspaceId, organization.id), eq(orgUnits.active, true)))
      .limit(1),
    db
      .select({
        id: orgUnits.id,
        name: orgUnits.name,
        externalId: orgUnits.externalId,
        path: orgUnits.path,
      })
      .from(jobs)
      .innerJoin(orgUnits, eq(orgUnits.id, jobs.orgUnitId))
      .where(and(eq(jobs.workspaceId, organization.id), eq(jobs.id, jobId)))
      .limit(1),
  ]);
  if (!row) return { hasChart: Boolean(anyUnit), unit: null };
  const trails = await trailsFor(organization.id, [row]);
  return {
    hasChart: true,
    unit: {
      id: row.id,
      name: row.name,
      externalId: row.externalId,
      trail: trails.get(row.id) ?? [],
    },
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
