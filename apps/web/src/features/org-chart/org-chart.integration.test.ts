import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, isNull } from "drizzle-orm";

import {
  customRoles,
  db,
  jobHiringTeam,
  jobs,
  member,
  orgImports,
  orgPeople,
  orgUnits,
  user,
} from "@tryjobs/db";

import { jobsAccessibleToMember, loadJobAccessTargets } from "@/features/jobs/member-access";
import { jobScopeSql, type WorkspaceSearchActor } from "@/features/search/scope";
import type { RoleScope } from "@/features/workspaces/permissions";
import {
  createAuthorizationFixture,
  RECRUITER_PERMISSIONS,
  type AuthorizationFixture,
} from "@/test-support/authorization-fixture";
import { runPipelineIntegration } from "@/test-support/pipeline-fixture";

const ctx = vi.hoisted(() => ({ workspaceId: "", userId: "", roleKey: "owner" }));

vi.mock("@/features/workspaces/context", () => ({
  getWorkspaceContext: vi.fn(async () => ({
    organization: { id: ctx.workspaceId, name: "Auth", slug: "auth" },
    user: { id: ctx.userId, email: "auth@example.test", name: "Auth User", image: null },
    membership: { id: "member", role: ctx.roleKey },
    role: ctx.roleKey,
    roleKey: ctx.roleKey,
    session: {},
  })),
  getWorkspaceContextOrNull: vi.fn(async () => null),
}));

import { requireJobPermission } from "@/features/workspaces/permissions-server";

import { searchOrgUnits } from "./data";
import { jobsInMemberUnits, usersAnsweringForJobUnit } from "./scope";
import { planOrgSnapshot } from "./snapshot";
import { importOrgSnapshot } from "./sync";

const UNIT: RoleScope = { jobAccess: "unit", departments: [], regions: [] };
const ASSIGNED: RoleScope = { jobAccess: "assigned", departments: [], regions: [] };

/**
 * A small synthetic company:
 *
 *   Acme (company)
 *   ├─ Head office desk (department, no branch above)   ← Rita, regional manager
 *   ├─ Store 1 (branch) ─ Operations, Sales             ← Mara manages, Sam sells
 *   └─ Store 2 (branch) ─ Operations                    ← Milo manages
 *
 * Mara and Milo report to Rita; Sam reports to Mara.
 */
function snapshot(extraPeople: unknown[] = []) {
  return {
    source: "Synthetic",
    units: [
      { id: "1", name: "Acme" },
      { id: "1.hq", parentId: "1", name: "Head office desk" },
      { id: "1.s1", parentId: "1", name: "Store 1", kind: "branch" },
      { id: "1.s1.ops", parentId: "1.s1", name: "Operations" },
      { id: "1.s1.sales", parentId: "1.s1", name: "Sales" },
      { id: "1.s2", parentId: "1", name: "Store 2", kind: "branch" },
      { id: "1.s2.ops", parentId: "1.s2", name: "Operations" },
    ],
    people: [
      { id: "rita", name: "Rita Example", jobTitle: "Regional Manager", unitId: "1.hq" },
      { id: "mara", name: "Mara Example", jobTitle: "Store Manager", unitId: "1.s1.ops", managerId: "rita" },
      { id: "milo", name: "Milo Example", jobTitle: "Store Manager", unitId: "1.s2.ops", managerId: "rita" },
      { id: "sam", name: "Sam Example", jobTitle: "Sales Consultant", unitId: "1.s1.sales", managerId: "mara" },
      ...extraPeople,
    ],
  };
}

describe.skipIf(!runPipelineIntegration)("org chart: load and unit job access (database)", () => {
  let fx: AuthorizationFixture;
  let unitRole = "";
  let assignedRole = "";
  const units: Record<string, string> = {};
  const people: Record<string, string> = {};
  const members: Record<string, string> = {};

  async function load(input: unknown) {
    const planned = planOrgSnapshot(input);
    if (!planned.ok) throw new Error(planned.error.code);
    return importOrgSnapshot({ workspaceId: fx.workspaceId, actorId: null, plan: planned.plan });
  }

  async function refreshIds() {
    for (const row of await db
      .select({ id: orgUnits.id, externalId: orgUnits.externalId })
      .from(orgUnits)
      .where(eq(orgUnits.workspaceId, fx.workspaceId))) {
      units[row.externalId] = row.id;
    }
    for (const row of await db
      .select({ id: orgPeople.id, externalId: orgPeople.externalId })
      .from(orgPeople)
      .where(eq(orgPeople.workspaceId, fx.workspaceId))) {
      people[row.externalId] = row.id;
    }
  }

  async function link(person: string, userId: string | null) {
    await db
      .update(orgPeople)
      .set({ memberId: userId ? members[userId]! : null })
      .where(eq(orgPeople.id, people[person]!));
  }

  const actor = (userId: string, scope: RoleScope): WorkspaceSearchActor => ({
    workspaceId: fx.workspaceId,
    userId,
    permissions: RECRUITER_PERMISSIONS,
    scope,
  });

  async function visibleJobs(userId: string, scope: RoleScope): Promise<string[]> {
    const rows = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        and(
          eq(jobs.workspaceId, fx.workspaceId),
          isNull(jobs.deletedAt),
          jobScopeSql(actor(userId, scope)),
        ),
      );
    return rows.map((row) => row.id).sort();
  }

  beforeAll(async () => {
    fx = await createAuthorizationFixture();
    unitRole = `unit-${randomUUID().slice(0, 8)}`;
    assignedRole = `assigned-${randomUUID().slice(0, 8)}`;
    await db.insert(customRoles).values([
      { workspaceId: fx.workspaceId, key: unitRole, name: unitRole, permissions: RECRUITER_PERMISSIONS, scope: UNIT },
      { workspaceId: fx.workspaceId, key: assignedRole, name: assignedRole, permissions: RECRUITER_PERMISSIONS, scope: ASSIGNED },
    ]);
    // The fixture's users are not members yet. `plain` and `none` sit on no
    // hiring team, so whatever they see comes from the org chart alone.
    for (const userId of [fx.users.plain, fx.users.none, fx.users.full]) {
      const id = `member-${randomUUID()}`;
      members[userId] = id;
      await db.insert(member).values({
        id,
        organizationId: fx.workspaceId,
        userId,
        role: unitRole,
        createdAt: new Date(),
      });
    }

    await load(snapshot());
    await refreshIds();
    await link("mara", fx.users.plain);
    await link("rita", fx.users.none);

    await db.update(jobs).set({ orgUnitId: units["1.s1.sales"]! }).where(eq(jobs.id, fx.jobA));
    await db.update(jobs).set({ orgUnitId: units["1.s2"]! }).where(eq(jobs.id, fx.jobB));
    await db.update(jobs).set({ orgUnitId: units["1.hq"]! }).where(eq(jobs.id, fx.jobUnassignedEmpty));
    // jobAssignedEmpty and jobDraft stay off the chart.
  });

  afterAll(async () => {
    if (!fx) return;
    await db.delete(orgImports).where(eq(orgImports.workspaceId, fx.workspaceId));
    await db.update(jobs).set({ orgUnitId: null }).where(eq(jobs.workspaceId, fx.workspaceId));
    await db.delete(orgPeople).where(eq(orgPeople.workspaceId, fx.workspaceId));
    await db.delete(orgUnits).where(eq(orgUnits.workspaceId, fx.workspaceId));
    await db.delete(member).where(inArray(member.id, Object.values(members)));
    await fx.cleanup();
  });

  it("writes paths from the root down and counts what the load did", async () => {
    const [sales] = await db
      .select({ path: orgUnits.path, kind: orgUnits.kind })
      .from(orgUnits)
      .where(eq(orgUnits.id, units["1.s1.sales"]!));
    expect(sales?.path).toBe(`/${units["1"]}/${units["1.s1"]}/${units["1.s1.sales"]}/`);
    expect(sales?.kind).toBe("department");

    const again = await load(snapshot());
    expect(again.units).toEqual({ total: 7, created: 0, updated: 0, deactivated: 0 });
    expect(again.people).toEqual({ total: 4, created: 0, updated: 0, deactivated: 0 });
  });

  it("finds units by name or code, with where they sit and how many people they hold", async () => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.users.full;
    ctx.roleKey = "owner";

    const byName = await searchOrgUnits("store");
    expect(byName.map((unit) => unit.name)).toEqual(["Store 1", "Store 2"]);
    expect(byName[0]).toMatchObject({
      kind: "branch",
      trail: ["Acme"],
      headcount: 2,
      childCount: 2,
    });

    // Two units are called "Operations": the trail tells them apart.
    const operations = await searchOrgUnits("OPERATIONS");
    expect(operations.map((unit) => unit.trail)).toEqual([
      ["Acme", "Store 1"],
      ["Acme", "Store 2"],
    ]);

    const byCode = await searchOrgUnits("1.S1.SA");
    expect(byCode.map((unit) => unit.name)).toEqual(["Sales"]);

    // The unit whose code was typed comes before the ones below it, whose
    // codes only start the same way; a name that merely contains the term is last.
    const ranked = await searchOrgUnits("1.s1");
    expect(ranked.map((unit) => unit.externalId)).toEqual(["1.s1", "1.s1.ops", "1.s1.sales"]);
    const contained = await searchOrgUnits("office");
    expect(contained.map((unit) => unit.name)).toEqual(["Head office desk"]);

    // Too short to search, and wildcards are plain characters.
    expect(await searchOrgUnits("s")).toEqual([]);
    expect(await searchOrgUnits("%%")).toEqual([]);
    expect(await searchOrgUnits("__")).toEqual([]);
  });

  it("keeps the unit search to people who can view members", async () => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.users.none;
    ctx.roleKey = fx.roleKeys.none;
    await expect(searchOrgUnits("store")).rejects.toThrow();
  });

  it("a store manager sees the jobs of their own store only", async () => {
    expect(await visibleJobs(fx.users.plain, UNIT)).toEqual([fx.jobA]);
  });

  it("a regional manager sees their own unit and the stores of the people below them", async () => {
    expect(await visibleJobs(fx.users.none, UNIT)).toEqual(
      [fx.jobA, fx.jobB, fx.jobUnassignedEmpty].sort(),
    );
  });

  it("a member with no person on the chart sees nothing from the chart, but keeps assigned jobs", async () => {
    expect(await visibleJobs(fx.users.full, UNIT)).toEqual([]);
    await db.insert(jobHiringTeam).values({
      workspaceId: fx.workspaceId,
      jobId: fx.jobDraft,
      userId: fx.users.full,
      role: "recruiter",
    });
    expect(await visibleJobs(fx.users.full, UNIT)).toEqual([fx.jobDraft]);
  });

  it("the chart gives nothing to a role limited to assigned jobs", async () => {
    expect(await visibleJobs(fx.users.plain, ASSIGNED)).toEqual([]);
  });

  it("answers the same question for one job and for many members", async () => {
    expect(await usersAnsweringForJobUnit(fx.workspaceId, fx.jobA)).toEqual(
      new Set([fx.users.plain, fx.users.none]),
    );
    expect(await usersAnsweringForJobUnit(fx.workspaceId, fx.jobB)).toEqual(
      new Set([fx.users.none]),
    );
    expect(await usersAnsweringForJobUnit(fx.workspaceId, fx.jobDraft)).toEqual(new Set());

    const all = [fx.jobA, fx.jobB, fx.jobUnassignedEmpty, fx.jobAssignedEmpty, fx.jobDraft];
    expect(await jobsInMemberUnits(fx.workspaceId, fx.users.plain, all)).toEqual(
      new Set([fx.jobA]),
    );
    const targets = await loadJobAccessTargets(fx.workspaceId, all);
    expect(
      await jobsAccessibleToMember({
        workspaceId: fx.workspaceId,
        userId: fx.users.plain,
        permission: "jobs:view",
        targets,
      }),
    ).toEqual(new Set([fx.jobA]));
  });

  it("guards a single job the same way as the lists", async () => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.users.plain;
    ctx.roleKey = unitRole;
    await expect(requireJobPermission("jobs:view", fx.jobA)).resolves.toBeTruthy();
    await expect(requireJobPermission("jobs:view", fx.jobB)).rejects.toThrow();
    await expect(requireJobPermission("jobs:view", fx.jobDraft)).rejects.toThrow();
    ctx.roleKey = assignedRole;
    await expect(requireJobPermission("jobs:view", fx.jobA)).rejects.toThrow();
  });

  it("stops counting a suspended member and a person who left the chart", async () => {
    await db.update(member).set({ status: "suspended" }).where(eq(member.id, members[fx.users.plain]!));
    expect(await visibleJobs(fx.users.plain, UNIT)).toEqual([]);
    await db.update(member).set({ status: "active" }).where(eq(member.id, members[fx.users.plain]!));

    // Mara leaves: the next load has no row for her. Rita still reaches Store 2
    // through Milo, and her own unit, but nobody she manages sits in Store 1.
    const without = snapshot();
    without.people = without.people.filter(
      (person) => (person as { id: string }).id !== "mara",
    );
    const summary = await load(without);
    expect(summary.people.deactivated).toBe(1);
    expect(summary.warnings).toEqual({ manager_not_found: 1 });
    expect(await visibleJobs(fx.users.plain, UNIT)).toEqual([]);
    expect(await visibleJobs(fx.users.none, UNIT)).toEqual(
      [fx.jobB, fx.jobUnassignedEmpty].sort(),
    );

    // She comes back in the next load, with her link to the member intact.
    const back = await load(snapshot());
    expect(back.people.updated).toBe(2);
    expect(await visibleJobs(fx.users.plain, UNIT)).toEqual([fx.jobA]);
  });

  it("links a person to a member by email only when the match is unambiguous", async () => {
    const [account] = await db
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, fx.users.full));
    const email = account!.email.toUpperCase();

    const twins = await load(
      snapshot([
        { id: "twin-1", name: "Twin One Example", unitId: "1.s2.ops", email },
        { id: "twin-2", name: "Twin Two Example", unitId: "1.s2.ops", email },
      ]),
    );
    expect(twins.membersLinked).toBe(0);

    const single = await load(
      snapshot([{ id: "twin-1", name: "Twin One Example", unitId: "1.s2.ops", email }]),
    );
    expect(single.membersLinked).toBe(1);
    expect(single.people.deactivated).toBe(1);
    expect(await visibleJobs(fx.users.full, UNIT)).toEqual([fx.jobB, fx.jobDraft].sort());
  });
});
