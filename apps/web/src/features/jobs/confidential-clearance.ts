import "server-only";

import { and, eq, inArray, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db, jobs, member, orgPeople } from "@tryjobs/db";

import type { ConfidentialClearance } from "@/features/search/scope";
import type { Permission } from "@/features/workspaces/permissions";

export type ClearanceLookup = (
  jobId: string,
  userId: string,
  permissions: readonly Permission[],
) => ConfidentialClearance;

/**
 * What any member has on each of `jobIds`, for the places that judge access in
 * memory, many members or many jobs at a time. The same rule as
 * `confidentialAccessSql`: the person replaced is out, and the permission does
 * not reach a job that replaces a colleague.
 */
export async function loadConfidentialClearance(
  workspaceId: string,
  jobIds: readonly string[],
): Promise<ClearanceLookup> {
  const replaced = alias(orgPeople, "replaced");
  const unique = [...new Set(jobIds)];
  const rows =
    unique.length === 0
      ? []
      : await db
          .select({
            jobId: jobs.id,
            userId: member.userId,
            personId: orgPeople.id,
            replacedId: replaced.id,
          })
          .from(jobs)
          .innerJoin(replaced, eq(replaced.id, jobs.replacesPersonId))
          .innerJoin(
            orgPeople,
            and(
              eq(orgPeople.workspaceId, workspaceId),
              or(
                eq(orgPeople.id, replaced.id),
                eq(orgPeople.managerId, replaced.managerId),
                eq(orgPeople.unitId, replaced.unitId),
              ),
            ),
          )
          .innerJoin(member, eq(member.id, orgPeople.memberId))
          .where(
            and(
              eq(jobs.workspaceId, workspaceId),
              eq(jobs.confidential, true),
              inArray(jobs.id, unique),
            ),
          );
  const key = (jobId: string, userId: string) => `${jobId}:${userId}`;
  const excluded = new Set<string>();
  const colleagues = new Set<string>();
  for (const row of rows) {
    (row.personId === row.replacedId ? excluded : colleagues).add(key(row.jobId, row.userId));
  }
  return (jobId, userId, permissions) => {
    if (excluded.has(key(jobId, userId))) return "excluded";
    return permissions.includes("confidential_jobs:view") && !colleagues.has(key(jobId, userId))
      ? "permitted"
      : "none";
  };
}

/** The user a job replaces, when the person on the chart is linked to a member. */
export async function replacedUserId(workspaceId: string, jobId: string): Promise<string | null> {
  const [row] = await db
    .select({ userId: member.userId })
    .from(jobs)
    .innerJoin(orgPeople, eq(orgPeople.id, jobs.replacesPersonId))
    .innerJoin(member, eq(member.id, orgPeople.memberId))
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.id, jobId)))
    .limit(1);
  return row?.userId ?? null;
}
