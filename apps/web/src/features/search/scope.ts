import "server-only";

import { and, eq, not, or, sql, type AnyColumn, type SQL } from "drizzle-orm";

import {
  applications,
  auditLogs,
  jobHiringTeam,
  jobs,
  member,
  orgPeople,
  poolEntries,
  tasks,
} from "@tryjobs/db";

import { jobInMemberUnitsSql } from "@/features/org-chart/scope";
import type {
  Permission,
  RoleScope,
} from "@/features/workspaces/permissions";

/**
 * Who is searching, resolved once per request from the role policy. `scope` is
 * the same `RoleScope` the pipeline and candidate actions enforce.
 */
export type WorkspaceSearchActor = {
  workspaceId: string;
  userId: string;
  permissions: readonly Permission[];
  scope: RoleScope;
};

export function actorHasPermission(
  actor: WorkspaceSearchActor,
  permission: Permission,
): boolean {
  return actor.permissions.includes(permission);
}

export function isUnrestrictedScope(scope: RoleScope): boolean {
  return (
    scope.jobAccess === "all" &&
    scope.departments.length === 0 &&
    scope.regions.length === 0
  );
}

/**
 * Pure mirror of the job-level rule in `requireJobPermission`: department and
 * region lists are case-insensitive allow-lists (empty means unrestricted, a
 * missing value never matches a non-empty list), and `assigned` access also
 * needs a hiring-team row. `isAssigned` is that membership. `unit` access
 * passes on a hiring-team row too, or when the job sits in the part of the org
 * chart the member answers for: `inMemberUnits`, which only `unit` reads.
 *
 * A confidential job asks for more, from every role (see
 * {@link confidentialAccessSql}). `clearance` is what the member has on it.
 */
export function jobVisibleUnderScope(
  scope: RoleScope,
  job: { department: string | null; region: string | null; confidential: boolean },
  isAssigned: boolean,
  inMemberUnits = false,
  clearance: ConfidentialClearance = "none",
): boolean {
  if (job.confidential) {
    if (clearance === "excluded") return false;
    if (clearance === "none" && !isAssigned) return false;
  }
  if (isUnrestrictedScope(scope)) return true;
  const allowedBy = (allowed: readonly string[], value: string | null) =>
    allowed.length === 0 ||
    (Boolean(value) &&
      allowed.some(
        (candidate) =>
          candidate.toLocaleLowerCase() === value!.toLocaleLowerCase(),
      ));
  if (!allowedBy(scope.departments, job.department)) return false;
  if (!allowedBy(scope.regions, job.region)) return false;
  if (scope.jobAccess === "all" || isAssigned) return true;
  return scope.jobAccess === "unit" && inMemberUnits;
}

/**
 * What a member has on a confidential job, besides its hiring team:
 * - `permitted`: they hold `confidential_jobs:view`, so the ordinary scope
 *   rules decide;
 * - `none`: the hiring team is the only way in;
 * - `excluded`: the job replaces them. Nothing opens it, the team included.
 */
export type ConfidentialClearance = "none" | "permitted" | "excluded";

/**
 * Predicate over a `jobs` row: confidentiality does not stand in the actor's
 * way. True for every job that is not confidential. A confidential one opens to
 * its hiring team and to holders of `confidential_jobs:view`, with two limits:
 *
 * - the person it replaces never sees it, whatever their role or team;
 * - the permission does not reach a job that replaces a colleague, someone in
 *   the holder's own unit or with the same manager. They need the team.
 *
 * Applies to every role, the ones with access to every job included.
 */
export function confidentialAccessSql(actor: WorkspaceSearchActor): SQL {
  const assigned = assignedSql(actor);
  const replacesActor = sql`exists (select 1 from ${orgPeople} as replaced inner join ${member} as replaced_member on replaced_member.id = replaced.member_id where replaced.id = ${jobs.replacesPersonId} and replaced_member.user_id = ${actor.userId})`;
  const replacesColleague = sql`exists (select 1 from ${orgPeople} as replaced inner join ${orgPeople} as self on self.workspace_id = replaced.workspace_id and (self.manager_id = replaced.manager_id or self.unit_id = replaced.unit_id) inner join ${member} as self_member on self_member.id = self.member_id where replaced.id = ${jobs.replacesPersonId} and self_member.user_id = ${actor.userId})`;
  const opened = actorHasPermission(actor, "confidential_jobs:view")
    ? sql`(${assigned} or not ${replacesColleague})`
    : assigned;
  return sql`(${jobs.confidential} = false or (not ${replacesActor} and ${opened}))`;
}

/**
 * Ids of the confidential jobs hidden from the actor, as one array. It does not
 * refer to the outer query, so Postgres works it out once per statement.
 */
function hiddenJobIdsSql(actor: WorkspaceSearchActor): SQL {
  return sql`array(select ${jobs.id} from ${jobs} where ${jobs.workspaceId} = ${actor.workspaceId} and ${jobs.confidential} and not ${confidentialAccessSql(actor)})`;
}

/** Predicate over a job id column: it names a confidential job hidden from the actor. */
export function namesHiddenJobSql(actor: WorkspaceSearchActor, jobId: AnyColumn | SQL): SQL {
  return sql`coalesce(${jobId} = any(${hiddenJobIdsSql(actor)}), false)`;
}

/** A text expression as a uuid, or null when it does not hold one. */
export function uuidOrNull(value: SQL): SQL {
  return sql`(case when (${value}) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then (${value})::uuid end)`;
}

/** Predicate over an application id column: the application is on a hidden confidential job. */
export function namesHiddenApplicationSql(
  actor: WorkspaceSearchActor,
  applicationId: AnyColumn | SQL,
): SQL {
  return sql`coalesce(${applicationId} in (select ${applications.id} from ${applications} where ${applications.jobId} = any(${hiddenJobIdsSql(actor)})), false)`;
}

function assignedSql(actor: WorkspaceSearchActor): SQL {
  return sql`exists (select 1 from ${jobHiringTeam} where ${jobHiringTeam.jobId} = ${jobs.id} and ${jobHiringTeam.userId} = ${actor.userId} and ${jobHiringTeam.workspaceId} = ${actor.workspaceId})`;
}

function lowerIn(column: AnyColumn, values: readonly string[]): SQL {
  return sql`lower(${column}) in (${sql.join(
    values.map((value) => sql`${value.toLowerCase()}`),
    sql`, `,
  )})`;
}

/**
 * The job-level predicates of an actor, as SQL over the `jobs` table. The
 * confidentiality rule is always among them, so there is at least one.
 */
function jobClauses(actor: WorkspaceSearchActor): SQL[] {
  const clauses: SQL[] = [confidentialAccessSql(actor)];
  if (actor.scope.departments.length > 0) {
    clauses.push(lowerIn(jobs.department, actor.scope.departments));
  }
  if (actor.scope.regions.length > 0) {
    clauses.push(lowerIn(jobs.jobLocationRegion, actor.scope.regions));
  }
  if (actor.scope.jobAccess === "assigned") {
    clauses.push(assignedSql(actor));
  } else if (actor.scope.jobAccess === "unit") {
    clauses.push(
      sql`(${assignedSql(actor)} or ${jobInMemberUnitsSql(actor.workspaceId, actor.userId)})`,
    );
  }
  return clauses;
}

/**
 * Predicate restricting a `jobs` row to the ones the actor may open: their role
 * scope, and confidentiality. An actor with access to every job still gets the
 * second. Used directly on jobs queries.
 */
export function jobScopeSql(actor: WorkspaceSearchActor): SQL {
  return sql`(${sql.join(jobClauses(actor), sql` and `)})`;
}

/**
 * Candidates are visible to a restricted actor only through an application on
 * a job inside their scope. A candidate with no such application is hidden,
 * matching `requireCandidatePermission`.
 */
export function candidateScopeSql(
  actor: WorkspaceSearchActor,
  candidateId: AnyColumn,
): SQL {
  if (isUnrestrictedScope(actor.scope)) {
    // Every candidate, except one whose applications are all on confidential
    // jobs hidden from the actor.
    const hidden = hiddenJobIdsSql(actor);
    return sql`(${candidateId} is null or ${candidateId} not in (select ${applications.candidateId} from ${applications} where ${applications.jobId} = any(${hidden})) or exists (select 1 from ${applications} where ${applications.candidateId} = ${candidateId} and not (${applications.jobId} = any(${hidden}))))`;
  }
  // A restricted user also keeps the candidates they created themselves while
  // those have no application yet, so a new candidate does not vanish before its
  // first application. Once any application exists, only scope decides. This mirrors
  // `requireCandidatePermission` (there is no creator column; the audit record
  // of the creation is the source).
  const createdByActor = sql`exists (select 1 from ${auditLogs} where ${auditLogs.workspaceId} = ${actor.workspaceId} and ${auditLogs.action} = 'candidate.created' and ${auditLogs.resourceType} = 'candidate' and ${auditLogs.resourceId} = ${candidateId}::text and ${auditLogs.actorId} = ${actor.userId}) and not exists (select 1 from ${applications} where ${applications.candidateId} = ${candidateId} and ${applications.workspaceId} = ${actor.workspaceId})`;
  const throughApplication = sql`exists (select 1 from ${applications} inner join ${jobs} on ${jobs.id} = ${applications.jobId} where ${applications.candidateId} = ${candidateId} and ${applications.workspaceId} = ${actor.workspaceId} and ${jobs.workspaceId} = ${actor.workspaceId} and ${jobs.deletedAt} is null and ${jobScopeSql(actor)})`;
  return sql`(${throughApplication} or ${createdByActor})`;
}

/**
 * Tasks are visible to a restricted actor when they are theirs (owned or
 * created by them), or when every link the task carries is inside the actor's
 * scope. A task with a job or application link is judged by those links only,
 * so a link to an out-of-scope application or job hides the task even when its
 * candidate has an in-scope application. The candidate is consulted only for an
 * unlinked task. Unlinked tasks owned by someone else stay hidden when the
 * candidate has no in-scope application.
 */
export function taskScopeSql(actor: WorkspaceSearchActor): SQL | undefined {
  if (isUnrestrictedScope(actor.scope)) {
    // Every task but someone else's about a confidential job hidden from the actor.
    return or(
      eq(tasks.ownerId, actor.userId),
      eq(tasks.createdById, actor.userId),
      and(
        not(namesHiddenJobSql(actor, tasks.jobId)),
        not(namesHiddenApplicationSql(actor, tasks.applicationId)),
        candidateScopeSql(actor, tasks.candidateId),
      ),
    );
  }
  const scopedJob = jobScopeSql(actor);
  const jobInScope = sql`exists (select 1 from ${jobs} where ${jobs.id} = ${tasks.jobId} and ${jobs.workspaceId} = ${actor.workspaceId} and ${jobs.deletedAt} is null and ${scopedJob})`;
  const applicationInScope = sql`exists (select 1 from ${applications} inner join ${jobs} on ${jobs.id} = ${applications.jobId} where ${applications.id} = ${tasks.applicationId} and ${applications.workspaceId} = ${actor.workspaceId} and ${jobs.deletedAt} is null and ${scopedJob})`;
  const candidateInScope = sql`exists (select 1 from ${applications} inner join ${jobs} on ${jobs.id} = ${applications.jobId} where ${applications.candidateId} = ${tasks.candidateId} and ${applications.workspaceId} = ${actor.workspaceId} and ${jobs.deletedAt} is null and ${scopedJob})`;
  const hasLink = sql`(${tasks.applicationId} is not null or ${tasks.jobId} is not null)`;
  const linksInScope = sql`(${tasks.applicationId} is null or ${applicationInScope}) and (${tasks.jobId} is null or ${jobInScope})`;
  const unlinked = sql`(${tasks.applicationId} is null and ${tasks.jobId} is null)`;
  return or(
    eq(tasks.ownerId, actor.userId),
    eq(tasks.createdById, actor.userId),
    and(hasLink, sql`(${linksInScope})`),
    and(unlinked, candidateInScope),
  );
}

/**
 * A pool entry is visible to a restricted actor when its pool job is inside
 * their scope, or when the candidate has an application on an in-scope job.
 * An entry with neither (no job, or only out-of-scope applications) is hidden.
 * An actor with access to every job sees every entry not tied to a confidential
 * job hidden from them.
 */
export function poolEntryScopeSql(actor: WorkspaceSearchActor): SQL | undefined {
  if (isUnrestrictedScope(actor.scope)) {
    return and(
      not(namesHiddenJobSql(actor, poolEntries.jobId)),
      candidateScopeSql(actor, poolEntries.candidateId),
    );
  }
  const scopedJob = jobScopeSql(actor);
  return or(
    sql`exists (select 1 from ${jobs} where ${jobs.id} = ${poolEntries.jobId} and ${jobs.workspaceId} = ${actor.workspaceId} and ${jobs.deletedAt} is null and ${scopedJob})`,
    candidateScopeSql(actor, poolEntries.candidateId),
  );
}
