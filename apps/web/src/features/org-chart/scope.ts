import "server-only";

import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";

import { db, jobs, member, orgPeople, orgUnits } from "@tryjobs/db";

/**
 * Role scope `unit`: a member sees the jobs placed in the part of the org chart
 * they answer for.
 *
 * The member is the workspace member linked to a person on the chart
 * (`org_people.member_id`). They answer for:
 *
 * - the branch they sit in, or their own unit when no branch is above it, and
 * - the same for everyone who reports to them, directly or through others.
 *
 * So a store manager gets their store, a regional manager gets the stores of
 * the managers below them, and a member with no person on the chart gets
 * nothing from this rule. A job counts when its unit is one of those or sits
 * below one. A job with no unit never counts.
 */

/**
 * The unit paths the member answers for, as `like` patterns in one array. It
 * does not refer to the outer query, so Postgres works it out once per
 * statement however many jobs are being filtered.
 */
function memberUnitPatternsSql(workspaceId: string, userId: string): SQL {
  return sql`array(
    with recursive team as (
      select person.id, person.unit_id
      from ${orgPeople} as person
      inner join ${member} as linked on linked.id = person.member_id
      where linked.user_id = ${userId}
        and linked.organization_id = ${workspaceId}
        and linked.status = 'active'
        and person.workspace_id = ${workspaceId}
        and person.active
      union
      select report.id, report.unit_id
      from ${orgPeople} as report
      inner join team on report.manager_id = team.id
      where report.workspace_id = ${workspaceId} and report.active
    )
    select distinct root.path || '%'
    from team
    inner join ${orgUnits} as seat on seat.id = team.unit_id
    inner join ${orgUnits} as root
      on root.id = any(string_to_array(trim(both '/' from seat.path), '/')::uuid[])
    where root.kind = 'branch' or root.id = seat.id
  )`;
}

/** Predicate over a `jobs` row: its unit is one the member answers for. */
export function jobInMemberUnitsSql(workspaceId: string, userId: string): SQL {
  return sql`exists (select 1 from ${orgUnits} as job_unit where job_unit.id = ${jobs.orgUnitId} and job_unit.workspace_id = ${workspaceId} and job_unit.path like any (${memberUnitPatternsSql(workspaceId, userId)}))`;
}

/** The jobs among `jobIds` whose unit the member answers for. */
export async function jobsInMemberUnits(
  workspaceId: string,
  userId: string,
  jobIds: readonly string[],
): Promise<Set<string>> {
  const unique = [...new Set(jobIds)];
  if (unique.length === 0) return new Set();
  const rows = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.workspaceId, workspaceId),
        inArray(jobs.id, unique),
        isNull(jobs.deletedAt),
        jobInMemberUnitsSql(workspaceId, userId),
      ),
    );
  return new Set(rows.map((row) => row.id));
}

/**
 * The users who answer for a job's unit: the reverse of
 * {@link jobInMemberUnitsSql}, for the places that ask "who can see this job"
 * about every member at once. Starts from the people who sit in the job's
 * branch, or in a unit above the job's, and walks up their reporting lines.
 */
export async function usersAnsweringForJobUnit(
  workspaceId: string,
  jobId: string,
): Promise<Set<string>> {
  const rows = await db.execute<{ user_id: string }>(sql`
    with recursive above as (
      select root.id, root.kind, root.path
      from ${jobs}
      inner join ${orgUnits} as job_unit on job_unit.id = ${jobs.orgUnitId}
      inner join ${orgUnits} as root
        on root.id = any(string_to_array(trim(both '/' from job_unit.path), '/')::uuid[])
      where ${jobs.id} = ${jobId}
        and ${jobs.workspaceId} = ${workspaceId}
        and job_unit.workspace_id = ${workspaceId}
    ),
    line as (
      select person.id, person.manager_id, person.member_id
      from ${orgPeople} as person
      inner join ${orgUnits} as seat on seat.id = person.unit_id
      where person.workspace_id = ${workspaceId}
        and person.active
        and exists (
          select 1 from above
          where above.id = seat.id
             or (above.kind = 'branch' and seat.path like above.path || '%')
        )
      union
      select manager.id, manager.manager_id, manager.member_id
      from ${orgPeople} as manager
      inner join line on manager.id = line.manager_id
      where manager.workspace_id = ${workspaceId} and manager.active
    )
    select distinct linked.user_id
    from line
    inner join ${member} as linked on linked.id = line.member_id
    where linked.organization_id = ${workspaceId} and linked.status = 'active'
  `);
  return new Set(Array.from(rows, (row) => row.user_id));
}
