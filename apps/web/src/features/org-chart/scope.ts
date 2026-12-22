import "server-only";

import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";

import { db, jobs, member, orgPeople, orgUnits } from "@tryjobs/db";

/**
 * Role scope `unit`: a member sees the jobs placed in the part of the org chart
 * they answer for.
 *
 * The member is the workspace member linked to a person on the chart
 * (`org_people.member_id`). Their team is that person and everyone who reports
 * to them, directly or through others. They answer for:
 *
 * - every branch they lead: one where more than half of the active people are
 *   in their team, and
 * - the unit each person of their team sits in, their own included.
 *
 * So a store manager gets their store, a regional manager gets the stores of
 * the managers below them, and a manager at head office gets their own area and
 * not the hundreds of people who happen to share the building. A member with no
 * person on the chart gets nothing from this rule. A job counts when its unit is
 * one of those or sits below one. A job with no unit never counts.
 */

/** Active people of the workspace with the branches their unit sits in or under. */
function branchSeatsSql(workspaceId: string): SQL {
  return sql`
    select seated.id as person_id, branch.id as branch_id, branch.path as branch_path
    from ${orgPeople} as seated
    inner join ${orgUnits} as seat on seat.id = seated.unit_id
    inner join ${orgUnits} as branch
      on branch.id = any(string_to_array(trim(both '/' from seat.path), '/')::uuid[])
    where seated.workspace_id = ${workspaceId} and seated.active and branch.kind = 'branch'`;
}

/**
 * The unit paths the member answers for, as `like` patterns in one array. It
 * does not refer to the outer query, so Postgres works it out once per
 * statement however many jobs are being filtered. `led` keeps the branches the
 * member leads and leaves out the single units.
 */
export function memberUnitPatternsSql(
  workspaceId: string,
  userId: string,
  part: "all" | "led" = "all",
): SQL {
  const seats =
    part === "led"
      ? sql``
      : sql`
    union
    select seat.path || '%'
    from team
    inner join ${orgUnits} as seat on seat.id = team.unit_id
    where not exists (
      select 1 from branch_seats
      inner join led on led.branch_id = branch_seats.branch_id
      where branch_seats.person_id = team.id
    )`;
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
    ),
    branch_seats as materialized (${branchSeatsSql(workspaceId)}),
    led as (
      select branch_seats.branch_id, branch_seats.branch_path
      from branch_seats
      left join team on team.id = branch_seats.person_id
      group by 1, 2
      having count(team.id) * 2 > count(*)
    )
    select led.branch_path || '%' from led${seats}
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
 * about every member at once. Walks up from the people who sit in the job's
 * branch, or in the job's unit or one above it, to the linked members above
 * them, then keeps the ones the rule holds for.
 */
export async function usersAnsweringForJobUnit(
  workspaceId: string,
  jobId: string,
): Promise<Set<string>> {
  const rows = await db.execute<{ user_id: string }>(sql`
    with recursive above as (
      select root.id, root.kind
      from ${jobs}
      inner join ${orgUnits} as job_unit on job_unit.id = ${jobs.orgUnitId}
      inner join ${orgUnits} as root
        on root.id = any(string_to_array(trim(both '/' from job_unit.path), '/')::uuid[])
      where ${jobs.id} = ${jobId}
        and ${jobs.workspaceId} = ${workspaceId}
        and job_unit.workspace_id = ${workspaceId}
    ),
    branch_seats as materialized (
      select seats.person_id, seats.branch_id
      from (${branchSeatsSql(workspaceId)}) as seats
      where seats.branch_id in (select id from above where kind = 'branch')
    ),
    line as (
      select person.id, person.manager_id, person.member_id
      from ${orgPeople} as person
      where person.workspace_id = ${workspaceId}
        and person.active
        and (
          person.unit_id in (select id from above)
          or person.id in (select person_id from branch_seats)
        )
      union
      select manager.id, manager.manager_id, manager.member_id
      from ${orgPeople} as manager
      inner join line on manager.id = line.manager_id
      where manager.workspace_id = ${workspaceId} and manager.active
    ),
    lead_member as (
      select distinct line.id, linked.user_id
      from line
      inner join ${member} as linked on linked.id = line.member_id
      where linked.organization_id = ${workspaceId} and linked.status = 'active'
    ),
    team as (
      select lead_member.user_id, person.id, person.unit_id
      from lead_member
      inner join ${orgPeople} as person on person.id = lead_member.id
      union
      select team.user_id, report.id, report.unit_id
      from ${orgPeople} as report
      inner join team on report.manager_id = team.id
      where report.workspace_id = ${workspaceId} and report.active
    ),
    branch_size as (
      select branch_id, count(*) as people from branch_seats group by branch_id
    )
    select team.user_id
    from team
    where team.unit_id in (select id from above)
    union
    select team.user_id
    from team
    inner join branch_seats on branch_seats.person_id = team.id
    inner join branch_size on branch_size.branch_id = branch_seats.branch_id
    group by team.user_id, branch_seats.branch_id, branch_size.people
    having count(*) * 2 > branch_size.people
  `);
  return new Set(Array.from(rows, (row) => row.user_id));
}
