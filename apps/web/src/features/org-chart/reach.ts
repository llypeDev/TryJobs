import "server-only";

import { and, eq, inArray, sql, type SQL } from "drizzle-orm";

import { db, jobRequisitions, member, orgCoverage, orgPeople, orgUnits } from "@tryjobs/db";

import { isUnrestrictedScope } from "@/features/search/scope";
import { getWorkspaceContext } from "@/features/workspaces/context";
import {
  getRolePolicy,
  requirePermission,
} from "@/features/workspaces/permissions-server";
import type { Permission, RoleScope } from "@/features/workspaces/permissions";

import { memberRootsSql, memberUnitPatternsSql, servedUnitPatternsSql } from "./scope";

/**
 * How much of the org chart a member reaches.
 *
 * A role with access to every job sees the whole chart. Any narrower role sees
 * the part the member answers for, the same part role scope `unit` uses for
 * jobs (see `scope.ts`): the branches they lead, the units their own team sits
 * in, and the same for the people and units they serve. In a branch they do not
 * lead they see the people of their team and nobody else. A member with no
 * person on the chart who serves nothing reaches nothing.
 *
 * Acting on a person (tagging them, opening their replacement) asks for more
 * than seeing them: see {@link personBelowViewerSql}.
 */
export type OrgReach = {
  kind: "all" | "own";
  workspaceId: string;
  userId: string;
  /** The member holds `org_tags:apply`: they see and set the tags of the people they act on. */
  canTag: boolean;
  /** The member holds `jobs:create`: they can open the replacement of someone they act on. */
  canCreateJobs: boolean;
};

export function orgReachFor(
  scope: RoleScope,
  workspaceId: string,
  userId: string,
  permissions: readonly Permission[] = [],
): OrgReach {
  return {
    kind: isUnrestrictedScope(scope) ? "all" : "own",
    workspaceId,
    userId,
    canTag: permissions.includes("org_tags:apply"),
    canCreateJobs: permissions.includes("jobs:create"),
  };
}

/** The signed-in member's reach. Throws unless they hold `permission`. */
export async function requireOrgReach(
  permission: Permission = "org_chart:view",
): Promise<OrgReach> {
  const context = await requirePermission(permission);
  const policy = await getRolePolicy(context.organization.id, context.roleKey);
  return orgReachFor(
    policy.scope,
    context.organization.id,
    context.user.id,
    policy.permissions,
  );
}

/**
 * The reach of a signed-in member who holds `permission` and reads the whole
 * chart, or null. For what is only right over all of it: who can be invited
 * from the chart, and how many people a role is suggested for.
 */
export async function wholeChartReach(permission: Permission): Promise<OrgReach | null> {
  const { organization, user, roleKey } = await getWorkspaceContext();
  const { scope, permissions } = await getRolePolicy(organization.id, roleKey);
  const reach = orgReachFor(scope, organization.id, user.id, permissions);
  const reads = permissions.includes("org_chart:view") && permissions.includes(permission);
  return reads && reach.kind === "all" ? reach : null;
}

/** Predicate over a unit path: the unit is one the member reaches. */
export function unitPathInReachSql(reach: OrgReach, path: SQL = sql`${orgUnits.path}`): SQL | undefined {
  if (reach.kind === "all") return undefined;
  return sql`${path} like any (${memberUnitPatternsSql(reach.workspaceId, reach.userId)})`;
}

/** The people who are the signed-in member on the chart: one at most. */
function viewerPersonIdsSql(reach: OrgReach): SQL {
  return sql`array(
    select self.id
    from ${orgPeople} as self
    inner join ${member} as linked on linked.id = self.member_id
    where linked.user_id = ${reach.userId}
      and linked.organization_id = ${reach.workspaceId}
      and linked.status = 'active'
      and self.workspace_id = ${reach.workspaceId}
  )`;
}

/**
 * The people the member's part of the chart is built from: themself, the people
 * they serve, and everyone who reports to one of them, directly or through
 * others. Like the unit patterns it does not refer to the outer query, so it is
 * worked out once per statement.
 */
export function viewerLineIdsSql(reach: OrgReach): SQL {
  return sql`array(
    with recursive roots as (${memberRootsSql(reach.workspaceId, reach.userId)}),
    line as (
      select roots.id from roots
      union
      select report.id
      from ${orgPeople} as report
      inner join line on report.manager_id = line.id
      where report.workspace_id = ${reach.workspaceId} and report.active
    )
    select line.id from line
  )`;
}

/**
 * The people the member may act on: everyone who reports to them, and everyone
 * in the part of the chart they serve, which is whoever reports to a person
 * they serve and whoever sits in a unit they serve. Serving a part of the chart
 * never reaches the member themself, their own managers or a colleague, someone
 * in the same unit or with the same manager.
 */
function viewerActsOnIdsSql(reach: OrgReach): SQL {
  return sql`array(
    with recursive self as (
      select person.id, person.unit_id, person.manager_id
      from ${orgPeople} as person
      inner join ${member} as linked on linked.id = person.member_id
      where linked.user_id = ${reach.userId}
        and linked.organization_id = ${reach.workspaceId}
        and linked.status = 'active'
        and person.workspace_id = ${reach.workspaceId}
        and person.active
    ),
    managers as (
      select self.manager_id as id from self where self.manager_id is not null
      union
      select manager.manager_id
      from ${orgPeople} as manager
      inner join managers on manager.id = managers.id
      where manager.manager_id is not null
    ),
    reports as (
      select report.id
      from ${orgPeople} as report
      inner join self on report.manager_id = self.id
      where report.workspace_id = ${reach.workspaceId} and report.active
      union
      select report.id
      from ${orgPeople} as report
      inner join reports on report.manager_id = reports.id
      where report.workspace_id = ${reach.workspaceId} and report.active
    ),
    served as (
      select report.id
      from ${orgPeople} as report
      inner join (${memberRootsSql(reach.workspaceId, reach.userId, "served")}) as head
        on report.manager_id = head.id
      where report.workspace_id = ${reach.workspaceId} and report.active
      union
      select report.id
      from ${orgPeople} as report
      inner join served on report.manager_id = served.id
      where report.workspace_id = ${reach.workspaceId} and report.active
    )
    select reports.id from reports
    where not exists (select 1 from self where self.id = reports.id)
    union
    select person.id
    from ${orgPeople} as person
    left join ${orgUnits} as seat on seat.id = person.unit_id
    where person.workspace_id = ${reach.workspaceId}
      and person.active
      and (
        exists (select 1 from served where served.id = person.id)
        or seat.path like any (array(${servedUnitPatternsSql(reach.workspaceId, reach.userId)}))
      )
      and not exists (select 1 from managers where managers.id = person.id)
      and not exists (
        select 1 from self
        where self.id = person.id
          or self.unit_id = person.unit_id
          or self.manager_id = person.manager_id
      )
  )`;
}

/**
 * Predicate over an `org_people` row: the member may see this person. They sit
 * in a branch the member leads or in a unit the member serves, or they are on
 * the line below the member or below someone the member serves. `person` is the
 * table or alias the row is read from.
 */
export function personInReachSql(
  reach: OrgReach,
  person: { id: SQL; unitId: SQL } = {
    id: sql`${orgPeople.id}`,
    unitId: sql`${orgPeople.unitId}`,
  },
): SQL | undefined {
  if (reach.kind === "all") return undefined;
  const patterns = memberUnitPatternsSql(reach.workspaceId, reach.userId, { part: "led" });
  return sql`(exists (select 1 from ${orgUnits} as seat where seat.id = ${person.unitId} and seat.workspace_id = ${reach.workspaceId} and seat.path like any (${patterns})) or ${person.id} = any (${viewerLineIdsSql(reach)}) or ${person.id} = any (${viewerPersonIdsSql(reach)}))`;
}

/**
 * Predicate over an `org_people` row: the member may act on this person. A
 * member who reaches the whole chart acts on anyone but themself. Anyone else
 * acts only on the people who report to them and on the part of the chart they
 * serve, so a colleague in the same unit, or the member's own manager, is out
 * even though the chart shows them.
 */
export function personBelowViewerSql(reach: OrgReach): SQL {
  if (reach.kind === "all") {
    return sql`not (${orgPeople.id} = any (${viewerPersonIdsSql(reach)}))`;
  }
  return sql`${orgPeople.id} = any (${viewerActsOnIdsSql(reach)})`;
}

/**
 * Predicate over a `job_requisitions` row, for a member limited to their own
 * unit: someone they may act on asked for it, or it is placed in the part of
 * the chart they serve.
 *
 * Sitting in the unit, or leading it, is not enough: the request to replace a
 * store manager is placed in that store, and the manager must not meet it. For
 * the same reason a member who serves an area does not see what is asked for the
 * very unit they sit in.
 */
export function requisitionInReachSql(reach: OrgReach): SQL {
  const served = memberUnitPatternsSql(reach.workspaceId, reach.userId, { from: "served" });
  return sql`(
    exists (
      select 1
      from ${orgPeople}
      inner join ${member} on ${member.id} = ${orgPeople.memberId}
      where ${orgPeople.workspaceId} = ${reach.workspaceId}
        and ${member.organizationId} = ${reach.workspaceId}
        and ${member.userId} = ${jobRequisitions.requestedById}
        and ${personBelowViewerSql(reach)}
    )
    or exists (
      select 1
      from ${orgUnits} as place
      where place.id = ${jobRequisitions.orgUnitId}
        and place.workspace_id = ${reach.workspaceId}
        and place.path like any (${served})
        and not exists (
          select 1 from ${orgPeople} as self
          where self.id = any (${viewerPersonIdsSql(reach)}) and self.unit_id = place.id
        )
    )
  )`;
}

/** The person the signed-in member is on the chart, if they are linked to one. */
export async function getViewerPersonId(reach: OrgReach): Promise<string | null> {
  const [row] = await db
    .select({ id: orgPeople.id })
    .from(orgPeople)
    .innerJoin(member, eq(member.id, orgPeople.memberId))
    .where(
      and(
        eq(orgPeople.workspaceId, reach.workspaceId),
        eq(member.organizationId, reach.workspaceId),
        eq(member.userId, reach.userId),
        eq(member.status, "active"),
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

/**
 * Whether the signed-in member serves any part of the chart besides their own.
 * What left the chart does not count: it opens nothing.
 */
export async function viewerServesChart(reach: OrgReach): Promise<boolean> {
  const [row] = await db
    .select({ id: orgCoverage.id })
    .from(orgCoverage)
    .innerJoin(member, eq(member.id, orgCoverage.memberId))
    .leftJoin(orgPeople, eq(orgPeople.id, orgCoverage.personId))
    .leftJoin(orgUnits, eq(orgUnits.id, orgCoverage.unitId))
    .where(
      and(
        eq(orgCoverage.workspaceId, reach.workspaceId),
        eq(member.organizationId, reach.workspaceId),
        eq(member.userId, reach.userId),
        eq(member.status, "active"),
        sql`coalesce(${orgPeople.active}, ${orgUnits.active}, false)`,
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** Whether the member may act on each of `personIds` (see {@link personBelowViewerSql}). */
export async function peopleBelowViewer(
  reach: OrgReach,
  personIds: readonly string[],
): Promise<Set<string>> {
  const unique = [...new Set(personIds)];
  if (unique.length === 0) return new Set();
  const rows = await db
    .select({ id: orgPeople.id })
    .from(orgPeople)
    .where(
      and(
        eq(orgPeople.workspaceId, reach.workspaceId),
        eq(orgPeople.active, true),
        inArray(orgPeople.id, unique),
        personBelowViewerSql(reach),
      ),
    );
  return new Set(rows.map((row) => row.id));
}
