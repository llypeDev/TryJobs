import "server-only";

import { and, eq, inArray, sql, type SQL } from "drizzle-orm";

import { db, member, orgPeople, orgUnits } from "@tryjobs/db";

import { isUnrestrictedScope } from "@/features/search/scope";
import {
  getRolePolicy,
  requirePermission,
} from "@/features/workspaces/permissions-server";
import type { Permission, RoleScope } from "@/features/workspaces/permissions";

import { memberUnitPatternsSql } from "./scope";

/**
 * How much of the org chart a member reaches.
 *
 * A role with access to every job sees the whole chart. Any narrower role sees
 * the part the member answers for, the same part role scope `unit` uses for
 * jobs (see `scope.ts`): the branches they lead, and the units their own team
 * sits in. In a branch they do not lead they see the people of their team and
 * nobody else. A member with no person on the chart reaches nothing.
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
 * Everyone who reports to the signed-in member, directly or through others,
 * without the member. Like the unit patterns it does not refer to the outer
 * query, so it is worked out once per statement.
 */
function viewerTeamIdsSql(reach: OrgReach): SQL {
  return sql`array(
    with recursive team as (
      select report.id
      from ${orgPeople} as report
      inner join ${orgPeople} as self on self.id = report.manager_id
      inner join ${member} as linked on linked.id = self.member_id
      where linked.user_id = ${reach.userId}
        and linked.organization_id = ${reach.workspaceId}
        and linked.status = 'active'
        and self.workspace_id = ${reach.workspaceId}
        and self.active
        and report.workspace_id = ${reach.workspaceId}
        and report.active
      union
      select report.id
      from ${orgPeople} as report
      inner join team on report.manager_id = team.id
      where report.workspace_id = ${reach.workspaceId} and report.active
    )
    select team.id from team
    where not (team.id = any (${viewerPersonIdsSql(reach)}))
  )`;
}

/**
 * Predicate over an `org_people` row: the member may see this person. They sit
 * in a branch the member leads, or they report to the member. `person` is the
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
  const patterns = memberUnitPatternsSql(reach.workspaceId, reach.userId, "led");
  return sql`(exists (select 1 from ${orgUnits} as seat where seat.id = ${person.unitId} and seat.workspace_id = ${reach.workspaceId} and seat.path like any (${patterns})) or ${person.id} = any (${viewerTeamIdsSql(reach)}) or ${person.id} = any (${viewerPersonIdsSql(reach)}))`;
}

/**
 * Predicate over an `org_people` row: the member may act on this person. A
 * member who reaches the whole chart acts on anyone but themself. Anyone else
 * acts only on the people who report to them, so a colleague in the same unit,
 * or the member's own manager, is out even though the chart shows them.
 */
export function personBelowViewerSql(reach: OrgReach): SQL {
  if (reach.kind === "all") {
    return sql`not (${orgPeople.id} = any (${viewerPersonIdsSql(reach)}))`;
  }
  return sql`${orgPeople.id} = any (${viewerTeamIdsSql(reach)})`;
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
