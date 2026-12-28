import "server-only";

import { and, eq, sql, type SQL } from "drizzle-orm";

import { db, member, orgPeople, orgUnits } from "@tryjobs/db";

import type { RoleScope } from "@/features/workspaces/permissions";

import { memberUnitPatternsSql } from "./scope";

/**
 * Where on the org chart a member may place a job or a requisition, and where
 * it goes when nobody says.
 *
 * Only role scope `unit` matters here. A member with it sees jobs by unit, so
 * they place things inside their own part of the chart: anywhere else they would
 * lose sight of them, and push them into the view of people who did not ask.
 */
export type Placer = { workspaceId: string; userId: string; scope: RoleScope };

export function placesInOwnUnits({ scope }: Pick<Placer, "scope">): boolean {
  return scope.jobAccess === "unit";
}

/** Predicate over an `org_units` row: the member may place something in it. */
export function unitPlaceableSql(placer: Placer): SQL | undefined {
  if (!placesInOwnUnits(placer)) return undefined;
  return sql`${orgUnits.path} like any (${memberUnitPatternsSql(placer.workspaceId, placer.userId)})`;
}

/** Whether the member may place something in this unit: on the chart, and theirs to use. */
export async function canPlaceInUnit(placer: Placer, unitId: string): Promise<boolean> {
  const [unit] = await db
    .select({ id: orgUnits.id })
    .from(orgUnits)
    .where(
      and(
        eq(orgUnits.workspaceId, placer.workspaceId),
        eq(orgUnits.id, unitId),
        eq(orgUnits.active, true),
        unitPlaceableSql(placer),
      ),
    )
    .limit(1);
  return Boolean(unit);
}

/**
 * The units a member opens things for: the branches they lead and the areas
 * they serve, or the unit they sit in when they have neither. None for a member
 * whose role is not limited to their own unit: a recruiter opens jobs for every
 * unit, and their own is no guess at which.
 */
export async function homeUnitIds(placer: Placer): Promise<string[]> {
  if (!placesInOwnUnits(placer)) return [];
  const { workspaceId, userId } = placer;
  const areas = await db
    .select({ id: orgUnits.id, path: orgUnits.path })
    .from(orgUnits)
    .where(
      and(
        eq(orgUnits.workspaceId, workspaceId),
        eq(orgUnits.active, true),
        sql`${orgUnits.path} || '%' = any (${memberUnitPatternsSql(workspaceId, userId, { part: "led" })})`,
      ),
    );
  // A branch inside another one the member also has is not a second choice.
  const outermost = areas.filter(
    (area) => !areas.some((other) => other.id !== area.id && area.path.startsWith(other.path)),
  );
  if (outermost.length > 0) return outermost.map((area) => area.id);

  const [seat] = await db
    .select({ id: orgUnits.id })
    .from(orgPeople)
    .innerJoin(member, eq(member.id, orgPeople.memberId))
    .innerJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
    .where(
      and(
        eq(orgPeople.workspaceId, workspaceId),
        eq(orgPeople.active, true),
        eq(orgUnits.active, true),
        eq(member.organizationId, workspaceId),
        eq(member.userId, userId),
        eq(member.status, "active"),
      ),
    )
    .limit(1);
  return seat ? [seat.id] : [];
}

/**
 * The unit something a member opens belongs to when they do not say. Null when
 * there is more than one to choose from, or none.
 */
export async function homeUnitId(placer: Placer): Promise<string | null> {
  const homes = await homeUnitIds(placer);
  return homes.length === 1 ? homes[0]! : null;
}
