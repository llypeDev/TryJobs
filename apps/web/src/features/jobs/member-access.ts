import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";

import {
  db,
  jobHiringTeam,
  jobs,
  member,
  user,
} from "@tryjobs/db";

import {
  jobsInMemberUnits,
  usersAnsweringForJobUnit,
} from "@/features/org-chart/scope";
import { jobVisibleUnderScope } from "@/features/search/scope";
import type { Permission } from "@/features/workspaces/permissions";
import { getRolePolicy } from "@/features/workspaces/permissions-server";

import { loadConfidentialClearance } from "./confidential-clearance";

/**
 * Who can do what on which job, for a user other than the current session
 * (an owner to assign, a teammate to ask for feedback). The same rule as
 * `requireJobPermission`: the role holds the permission, the job is inside the
 * role's department/region lists, `assigned` access needs a hiring-team row, and
 * `unit` access needs that row or a job in the member's part of the org chart.
 */

export type MemberPolicy = Awaited<ReturnType<typeof getRolePolicy>>;

export type JobAccessTarget = {
  id: string;
  department: string | null;
  region: string | null;
  /** Opens to its hiring team and to holders of `confidential_jobs:view`. */
  confidential: boolean;
};

/** The policy of an active member, or null when the user is not an active member. */
export async function getActiveMemberPolicy(
  workspaceId: string,
  userId: string,
): Promise<MemberPolicy | null> {
  const [row] = await db
    .select({ role: member.role })
    .from(member)
    .where(
      and(
        eq(member.organizationId, workspaceId),
        eq(member.userId, userId),
        eq(member.status, "active"),
      ),
    )
    .limit(1);
  if (!row) return null;
  return getRolePolicy(workspaceId, row.role);
}

/** Live jobs of the workspace, with the fields the scope rule reads. */
export async function loadJobAccessTargets(
  workspaceId: string,
  jobIds: readonly string[],
): Promise<JobAccessTarget[]> {
  const unique = [...new Set(jobIds)];
  if (unique.length === 0) return [];
  return db
    .select({
      id: jobs.id,
      department: jobs.department,
      region: jobs.jobLocationRegion,
      confidential: jobs.confidential,
    })
    .from(jobs)
    .where(
      and(
        eq(jobs.workspaceId, workspaceId),
        inArray(jobs.id, unique),
        isNull(jobs.deletedAt),
      ),
    );
}

/**
 * The jobs among `targets` the member may use `permission` on. A member who is
 * inactive, or whose role lacks the permission, gets an empty set.
 */
export async function jobsAccessibleToMember(input: {
  workspaceId: string;
  userId: string;
  permission: Permission;
  targets: readonly JobAccessTarget[];
}): Promise<Set<string>> {
  const policy = await getActiveMemberPolicy(input.workspaceId, input.userId);
  if (!policy || !policy.permissions.includes(input.permission)) return new Set();
  if (input.targets.length === 0) return new Set();
  const assigned = new Set(
    (
      await db
        .select({ jobId: jobHiringTeam.jobId })
        .from(jobHiringTeam)
        .where(
          and(
            eq(jobHiringTeam.workspaceId, input.workspaceId),
            eq(jobHiringTeam.userId, input.userId),
            inArray(
              jobHiringTeam.jobId,
              input.targets.map((target) => target.id),
            ),
          ),
        )
    ).map((row) => row.jobId),
  );
  const inUnits =
    policy.scope.jobAccess === "unit"
      ? await jobsInMemberUnits(
          input.workspaceId,
          input.userId,
          input.targets.map((target) => target.id),
        )
      : new Set<string>();
  const clearance = await loadConfidentialClearance(
    input.workspaceId,
    input.targets.filter((target) => target.confidential).map((target) => target.id),
  );
  return new Set(
    input.targets
      .filter((target) =>
        jobVisibleUnderScope(
          policy.scope,
          target,
          assigned.has(target.id),
          inUnits.has(target.id),
          clearance(target.id, input.userId, policy.permissions),
        ),
      )
      .map((target) => target.id),
  );
}

export type EligibleMember = { userId: string; name: string; email: string };

/**
 * Active members who hold `permission` and can see the job: the pool a
 * recruiter picks an owner or a feedback reviewer from.
 */
export async function listMembersWithJobAccess(input: {
  workspaceId: string;
  job: JobAccessTarget;
  permission: Permission;
}): Promise<EligibleMember[]> {
  const [members, team, answering, clearance] = await Promise.all([
    db
      .select({
        userId: member.userId,
        role: member.role,
        name: user.name,
        email: user.email,
      })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(
        and(
          eq(member.organizationId, input.workspaceId),
          eq(member.status, "active"),
        ),
      )
      .orderBy(user.name),
    db
      .select({ userId: jobHiringTeam.userId })
      .from(jobHiringTeam)
      .where(
        and(
          eq(jobHiringTeam.workspaceId, input.workspaceId),
          eq(jobHiringTeam.jobId, input.job.id),
        ),
      ),
    usersAnsweringForJobUnit(input.workspaceId, input.job.id),
    loadConfidentialClearance(input.workspaceId, input.job.confidential ? [input.job.id] : []),
  ]);
  const assigned = new Set(team.map((row) => row.userId));
  const policies = new Map<string, MemberPolicy>();
  const eligible: EligibleMember[] = [];
  for (const row of members) {
    let policy = policies.get(row.role);
    if (!policy) {
      policy = await getRolePolicy(input.workspaceId, row.role);
      policies.set(row.role, policy);
    }
    if (!policy.permissions.includes(input.permission)) continue;
    if (
      !jobVisibleUnderScope(
        policy.scope,
        input.job,
        assigned.has(row.userId),
        answering.has(row.userId),
        clearance(input.job.id, row.userId, policy.permissions),
      )
    ) {
      continue;
    }
    eligible.push({ userId: row.userId, name: row.name, email: row.email });
  }
  return eligible;
}

/**
 * The users among `userIds` who can open the job. For telling people about a
 * confidential job: a list built from "the team, or else everyone" must not
 * reach a member the job is hidden from.
 */
export async function keepMembersWithJobAccess(input: {
  workspaceId: string;
  job: JobAccessTarget;
  userIds: readonly string[];
}): Promise<string[]> {
  const unique = [...new Set(input.userIds)];
  if (unique.length === 0) return [];
  const allowed = new Set(
    (
      await listMembersWithJobAccess({
        workspaceId: input.workspaceId,
        job: input.job,
        permission: "jobs:view",
      })
    ).map((entry) => entry.userId),
  );
  return unique.filter((userId) => allowed.has(userId));
}
