import "server-only";

import { and, asc, count, eq, ilike, isNotNull, or, sql } from "drizzle-orm";

import { db, member, orgCoverage, orgPeople, orgUnits } from "@tryjobs/db";

import type { RoleScope } from "@/features/workspaces/permissions";
import {
  getRolePolicy,
  manageMemberRolePrivilegeError,
  requirePermission,
} from "@/features/workspaces/permissions-server";
import { roleSuggester } from "@/features/workspaces/role-titles";

import type {
  MemberChartNote,
  MemberCoverage,
  OrgCoverageFailure,
  OrgCoverageTarget,
} from "./coverage-shared";
import { trailsFor } from "./job-unit";
import { orgReachFor, unitPathInReachSql, viewerLineIdsSql, type OrgReach } from "./reach";
import { branchSeatsSql } from "./scope";
import { escapeLike, unitSearchSql } from "./unit-search";

/**
 * Which part of the org chart each member serves (`org_coverage`), for the
 * people who hold `org_coverage:manage`.
 *
 * This decides what a member with role scope `unit` sees, so it is held to two
 * ceilings: the member's role must be below the caller's, as for any other
 * change to a member, and a caller who does not read the whole chart hands out
 * only the people and units inside their own part of it.
 */

const PEOPLE_LIMIT = 30;
const UNITS_LIMIT = 15;

export async function requireCoverageManager() {
  const context = await requirePermission("org_coverage:manage");
  const policy = await getRolePolicy(context.organization.id, context.roleKey);
  return {
    context,
    reach: orgReachFor(policy.scope, context.organization.id, context.user.id, policy.permissions),
  };
}

type CoverageManager = Awaited<ReturnType<typeof requireCoverageManager>>;

export type CoverageMember = { id: string; userId: string; role: string };

/** The member whose area is being read or changed, and why the caller may not change it. */
export async function coverageMember(
  { context }: CoverageManager,
  memberId: string,
): Promise<{ member: CoverageMember; lockedReason: string | null } | null> {
  const [row] = await db
    .select({ id: member.id, userId: member.userId, role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, context.organization.id), eq(member.id, memberId)))
    .limit(1);
  if (!row) return null;
  return {
    member: row,
    lockedReason: await manageMemberRolePrivilegeError(context, row.role, row.userId),
  };
}

const uuidList = (ids: readonly string[]) =>
  sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );

type Size = { branches: number; people: number };

/** What each person answers for: the branches they lead and the people below them. */
async function sizesOfPeople(
  workspaceId: string,
  personIds: readonly string[],
): Promise<Map<string, Size>> {
  if (personIds.length === 0) return new Map();
  const rows = await db.execute<{ root: string; people: number; branches: number }>(sql`
    with recursive team as (
      select person.id as root, person.id
      from ${orgPeople} as person
      where person.workspace_id = ${workspaceId} and person.active and person.id in (${uuidList(personIds)})
      union
      select team.root, report.id
      from ${orgPeople} as report
      inner join team on report.manager_id = team.id
      where report.workspace_id = ${workspaceId} and report.active
    ),
    branch_seats as materialized (${branchSeatsSql(workspaceId)}),
    branch_size as (
      select branch_id, count(*) as people from branch_seats group by branch_id
    ),
    led as (
      select team.root, branch_seats.branch_id
      from team
      inner join branch_seats on branch_seats.person_id = team.id
      inner join branch_size on branch_size.branch_id = branch_seats.branch_id
      group by team.root, branch_seats.branch_id, branch_size.people
      having count(*) * 2 > branch_size.people
    )
    select team.root,
      (count(*) - 1)::int as people,
      (select count(*) from led where led.root = team.root)::int as branches
    from team
    group by team.root
  `);
  return new Map(
    Array.from(rows, (row) => [row.root, { branches: row.branches, people: row.people }]),
  );
}

/** What each unit holds: its branches, itself included, and the people in it. */
async function sizesOfUnits(
  workspaceId: string,
  unitIds: readonly string[],
): Promise<Map<string, Size>> {
  if (unitIds.length === 0) return new Map();
  const rows = await db.execute<{ id: string; people: number; branches: number }>(sql`
    select root.id,
      (
        select count(*) from ${orgUnits} as branch
        where branch.workspace_id = ${workspaceId}
          and branch.kind = 'branch'
          and branch.active
          and branch.path like root.path || '%'
      )::int as branches,
      (
        select count(*) from ${orgPeople} as person
        inner join ${orgUnits} as seat on seat.id = person.unit_id
        where person.workspace_id = ${workspaceId}
          and person.active
          and seat.path like root.path || '%'
      )::int as people
    from ${orgUnits} as root
    where root.workspace_id = ${workspaceId} and root.id in (${uuidList(unitIds)})
  `);
  return new Map(
    Array.from(rows, (row) => [row.id, { branches: row.branches, people: row.people }]),
  );
}

const NO_SIZE: Size = { branches: 0, people: 0 };

type PersonRow = {
  id: string;
  name: string;
  externalId: string;
  jobTitle: string | null;
  active: boolean;
};
type UnitRow = { id: string; name: string; externalId: string; path: string; active: boolean };

async function peopleTargets(
  workspaceId: string,
  rows: readonly PersonRow[],
): Promise<OrgCoverageTarget[]> {
  const sizes = await sizesOfPeople(
    workspaceId,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    kind: "person",
    id: row.id,
    name: row.name,
    externalId: row.externalId,
    detail: row.jobTitle,
    ...(sizes.get(row.id) ?? NO_SIZE),
  }));
}

async function unitTargets(
  workspaceId: string,
  rows: readonly UnitRow[],
): Promise<OrgCoverageTarget[]> {
  const [sizes, trails] = await Promise.all([
    sizesOfUnits(
      workspaceId,
      rows.map((row) => row.id),
    ),
    trailsFor(workspaceId, rows),
  ]);
  return rows.map((row) => ({
    kind: "unit",
    id: row.id,
    name: row.name,
    externalId: row.externalId,
    detail: trails.get(row.id)?.join(" › ") || null,
    ...(sizes.get(row.id) ?? NO_SIZE),
  }));
}

const personColumns = {
  id: orgPeople.id,
  name: orgPeople.name,
  externalId: orgPeople.externalId,
  jobTitle: orgPeople.jobTitle,
  active: orgPeople.active,
} as const;

const unitColumns = {
  id: orgUnits.id,
  name: orgUnits.name,
  externalId: orgUnits.externalId,
  path: orgUnits.path,
  active: orgUnits.active,
} as const;

/**
 * People the caller may hand out: anyone, or for a caller who reads only their
 * part of the chart, the people that part is built from. Someone who merely
 * sits in it could answer for much more than the caller does.
 */
function personToHandOut(reach: OrgReach) {
  return reach.kind === "all"
    ? undefined
    : sql`${orgPeople.id} = any (${viewerLineIdsSql(reach)})`;
}

/** The person or unit a caller wants to hand out, or null when they may not. */
export async function findCoverageTarget(
  { context, reach }: CoverageManager,
  kind: "person" | "unit",
  id: string,
): Promise<{ id: string } | null> {
  const workspaceId = context.organization.id;
  const [row] =
    kind === "person"
      ? await db
          .select({ id: orgPeople.id })
          .from(orgPeople)
          .where(
            and(
              eq(orgPeople.workspaceId, workspaceId),
              eq(orgPeople.id, id),
              eq(orgPeople.active, true),
              personToHandOut(reach),
            ),
          )
          .limit(1)
      : await db
          .select({ id: orgUnits.id })
          .from(orgUnits)
          .where(
            and(
              eq(orgUnits.workspaceId, workspaceId),
              eq(orgUnits.id, id),
              eq(orgUnits.active, true),
              unitPathInReachSql(reach),
            ),
          )
          .limit(1);
  return row ?? null;
}

/**
 * People and units to hand out, by name, job title, employee number or unit
 * code. Only people with somebody under them are listed: serving anyone else
 * would open no more than the unit they sit in, which can be picked itself.
 */
export async function searchCoverageTargets(query: string): Promise<OrgCoverageTarget[]> {
  const { context, reach } = await requireCoverageManager();
  const workspaceId = context.organization.id;
  const term = query.trim().slice(0, 100);
  if (term.length < 2) return [];
  const pattern = `%${escapeLike(term)}%`;
  const units = unitSearchSql(term);
  const [peopleRows, unitRows] = await Promise.all([
    db
      .select(personColumns)
      .from(orgPeople)
      .where(
        and(
          eq(orgPeople.workspaceId, workspaceId),
          eq(orgPeople.active, true),
          or(
            ilike(orgPeople.name, pattern),
            ilike(orgPeople.jobTitle, pattern),
            ilike(orgPeople.externalId, pattern),
          ),
          sql`exists (select 1 from ${orgPeople} as report where report.workspace_id = ${workspaceId} and report.manager_id = ${orgPeople.id} and report.active)`,
          personToHandOut(reach),
        ),
      )
      .orderBy(asc(orgPeople.name), asc(orgPeople.externalId))
      .limit(PEOPLE_LIMIT),
    db
      .select(unitColumns)
      .from(orgUnits)
      .where(
        and(
          eq(orgUnits.workspaceId, workspaceId),
          eq(orgUnits.active, true),
          units.where,
          unitPathInReachSql(reach),
        ),
      )
      .orderBy(...units.orderBy)
      .limit(UNITS_LIMIT),
  ]);
  const [people, places] = await Promise.all([
    peopleTargets(workspaceId, peopleRows),
    unitTargets(workspaceId, unitRows),
  ]);
  return [...people, ...places];
}

/** What one member serves, who they are on the chart, and whether the caller may change it. */
export async function getMemberCoverage(
  memberId: string,
): Promise<MemberCoverage | OrgCoverageFailure> {
  const manager = await requireCoverageManager();
  const { context, reach } = manager;
  const workspaceId = context.organization.id;
  const found = await coverageMember(manager, memberId);
  if (!found) return { ok: false, code: "memberNotFound" };

  const ofMember = and(
    eq(orgCoverage.workspaceId, workspaceId),
    eq(orgCoverage.memberId, found.member.id),
  );
  const readsWholeChart = reach.kind === "all";
  const [policy, peopleRows, unitRows, [self]] = await Promise.all([
    getRolePolicy(workspaceId, found.member.role),
    db
      .select({
        ...personColumns,
        entryId: orgCoverage.id,
        inReach: sql<boolean>`coalesce(${personToHandOut(reach) ?? sql`true`}, false)`,
      })
      .from(orgCoverage)
      .innerJoin(orgPeople, eq(orgPeople.id, orgCoverage.personId))
      .where(ofMember)
      .orderBy(asc(orgPeople.name)),
    db
      .select({
        ...unitColumns,
        entryId: orgCoverage.id,
        inReach: sql<boolean>`coalesce(${unitPathInReachSql(reach) ?? sql`true`}, false)`,
      })
      .from(orgCoverage)
      .innerJoin(orgUnits, eq(orgUnits.id, orgCoverage.unitId))
      .where(ofMember)
      .orderBy(asc(orgUnits.name)),
    readsWholeChart
      ? db
          .select({ name: orgPeople.name, jobTitle: orgPeople.jobTitle, active: orgPeople.active })
          .from(orgPeople)
          .where(
            and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.memberId, found.member.id)),
          )
          .limit(1)
      : Promise.resolve([]),
  ]);

  const [people, places] = await Promise.all([
    peopleTargets(
      workspaceId,
      peopleRows.filter((row) => row.inReach),
    ),
    unitTargets(
      workspaceId,
      unitRows.filter((row) => row.inReach),
    ),
  ]);
  const targets = new Map([...people, ...places].map((target) => [target.id, target]));
  return {
    ok: true,
    entries: [...peopleRows, ...unitRows].map((row) => ({
      id: row.entryId,
      target: targets.get(row.id) ?? null,
      gone: !row.active,
    })),
    ...(readsWholeChart ? { person: self ?? null } : {}),
    jobAccess: policy.scope.jobAccess,
    lockedReason: found.lockedReason,
  };
}

/**
 * For the members list: who serves what, who is limited to a part of the chart
 * they do not have, and, for a caller who reads the whole chart, who left it
 * with their account open and whose job title now suggests another role. Null
 * when the workspace has no chart: there is nothing to serve.
 */
export async function listMemberChartNotes(
  roles: readonly { key: string; scope: RoleScope; jobTitles: readonly string[] }[],
  members: readonly { id: string; role: string; status: string }[],
): Promise<Record<string, MemberChartNote> | null> {
  const { context, reach } = await requireCoverageManager();
  const workspaceId = context.organization.id;
  const [[anyone], areas, linked] = await Promise.all([
    db
      .select({ id: orgPeople.id })
      .from(orgPeople)
      .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.active, true)))
      .limit(1),
    db
      .select({
        memberId: orgCoverage.memberId,
        total: count(),
        gone: sql<number>`(count(*) filter (where not coalesce(${orgPeople.active}, ${orgUnits.active}, false)))::int`,
      })
      .from(orgCoverage)
      .leftJoin(orgPeople, eq(orgPeople.id, orgCoverage.personId))
      .leftJoin(orgUnits, eq(orgUnits.id, orgCoverage.unitId))
      .where(eq(orgCoverage.workspaceId, workspaceId))
      .groupBy(orgCoverage.memberId),
    db
      .select({
        memberId: orgPeople.memberId,
        jobTitle: orgPeople.jobTitle,
        active: orgPeople.active,
      })
      .from(orgPeople)
      .where(and(eq(orgPeople.workspaceId, workspaceId), isNotNull(orgPeople.memberId))),
  ]);
  if (!anyone) return null;
  const areaOf = new Map(areas.map((row) => [row.memberId, row]));
  const personOf = new Map(linked.map((row) => [row.memberId, row]));
  const roleOf = new Map(roles.map((role) => [role.key, role]));
  const suggest = roleSuggester(roles);
  // Which account a person signs in with is only for who reads the whole chart.
  const readsWholeChart = reach.kind === "all";
  const notes: Record<string, MemberChartNote> = {};
  for (const row of members) {
    const role = roleOf.get(row.role);
    const person = personOf.get(row.id);
    // A closed account asks for nothing: it only says what someone else may have to take over.
    const open = row.status === "active";
    const served = areaOf.get(row.id)?.total ?? 0;
    const gone = open ? (areaOf.get(row.id)?.gone ?? 0) : 0;
    const nowhere =
      open && role?.scope.jobAccess === "unit" && !person?.active && served === gone;
    const left = readsWholeChart && open && person?.active === false;
    const suggested =
      readsWholeChart && open && person?.active && role && role.jobTitles.length > 0
        ? suggest(person.jobTitle)
        : null;
    const note: MemberChartNote = {
      area: served > 0 || nowhere ? { served, gone, nowhere } : null,
      left,
      suggestedRole: suggested === row.role ? null : suggested,
    };
    if (note.area || note.left || note.suggestedRole) notes[row.id] = note;
  }
  return notes;
}
