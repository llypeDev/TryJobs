import "server-only";

import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";

import { db, jobs, member, orgCoverage, orgPeople, orgUnits } from "@tryjobs/db";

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
 * not the hundreds of people who happen to share the building.
 *
 * A member can also serve parts of the chart that are not theirs
 * (`org_coverage`): an HR partner who looks after some regional managers gets
 * what each of those managers answers for, worked out the same way and
 * following the chart as it changes, and a recruiter who looks after a
 * distribution center gets that unit.
 *
 * A member with no person on the chart who serves nothing gets nothing from
 * this rule. A job counts when its unit is one of those or sits below one. A job
 * with no unit never counts.
 */

/** `served` leaves out what the member gets from their own place on the chart. */
type ChartSource = "all" | "served";

/**
 * Where a member's part of the chart starts, as `(id, unit_id)` rows: the
 * person they are on it, and the people they serve.
 */
export function memberRootsSql(
  workspaceId: string,
  userId: string,
  from: ChartSource = "all",
): SQL {
  const served = sql`
    select person.id, person.unit_id
    from ${orgCoverage} as coverage
    inner join ${member} as linked on linked.id = coverage.member_id
    inner join ${orgPeople} as person on person.id = coverage.person_id
    where linked.user_id = ${userId}
      and linked.organization_id = ${workspaceId}
      and linked.status = 'active'
      and person.workspace_id = ${workspaceId}
      and person.active`;
  if (from === "served") return served;
  return sql`
    select person.id, person.unit_id
    from ${orgPeople} as person
    inner join ${member} as linked on linked.id = person.member_id
    where linked.user_id = ${userId}
      and linked.organization_id = ${workspaceId}
      and linked.status = 'active'
      and person.workspace_id = ${workspaceId}
      and person.active
    union
    ${served}`;
}

/**
 * The units a member serves, as rows of `like` patterns over a unit path. One
 * that left the chart opens nothing, like a person who did.
 */
export function servedUnitPatternsSql(workspaceId: string, userId: string): SQL {
  return sql`
    select unit.path || '%'
    from ${orgCoverage} as coverage
    inner join ${member} as linked on linked.id = coverage.member_id
    inner join ${orgUnits} as unit on unit.id = coverage.unit_id
    where linked.user_id = ${userId}
      and linked.organization_id = ${workspaceId}
      and linked.status = 'active'
      and unit.workspace_id = ${workspaceId}
      and unit.active`;
}

/** Active people of the workspace with the branches their unit sits in or under. */
export function branchSeatsSql(workspaceId: string): SQL {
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
 * statement however many jobs are being filtered. `part: "led"` keeps the
 * branches the member leads and the units they serve, and leaves out the single
 * units their team sits in.
 */
export function memberUnitPatternsSql(
  workspaceId: string,
  userId: string,
  { part = "all", from = "all" }: { part?: "all" | "led"; from?: ChartSource } = {},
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
    with recursive roots as (${memberRootsSql(workspaceId, userId, from)}),
    team as (
      select roots.id, roots.unit_id from roots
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
    union
    ${servedUnitPatternsSql(workspaceId, userId)}
  )`;
}

/**
 * Predicate over a `jobs` row: its unit is one the member answers for. The
 * units are listed once per statement and looked up by id. Asked job by job,
 * the listings of a member who answers for hundreds of branches take seconds.
 */
export function jobInMemberUnitsSql(workspaceId: string, userId: string): SQL {
  return sql`(${jobs.orgUnitId} is not null and ${jobs.orgUnitId} in (select job_unit.id from ${orgUnits} as job_unit where job_unit.workspace_id = ${workspaceId} and job_unit.path like any (${memberUnitPatternsSql(workspaceId, userId)})))`;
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
 * them and the members who serve one of those people, then keeps the ones the
 * rule holds for. Whoever serves the unit itself, or one above it, is in too.
 */
export async function usersAnsweringForJobUnit(
  workspaceId: string,
  jobId: string,
): Promise<Set<string>> {
  const rows = await db.execute<{ user_id: string }>(sql`
    with recursive above as (
      select root.id, root.kind, root.active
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
      select line.id, linked.user_id
      from line
      inner join ${member} as linked on linked.id = line.member_id
      where linked.organization_id = ${workspaceId} and linked.status = 'active'
      union
      select line.id, linked.user_id
      from line
      inner join ${orgCoverage} as coverage on coverage.person_id = line.id
      inner join ${member} as linked on linked.id = coverage.member_id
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
    union
    select linked.user_id
    from ${orgCoverage} as coverage
    inner join ${member} as linked on linked.id = coverage.member_id
    where coverage.unit_id in (select id from above where active)
      and linked.organization_id = ${workspaceId}
      and linked.status = 'active'
  `);
  return new Set(Array.from(rows, (row) => row.user_id));
}
