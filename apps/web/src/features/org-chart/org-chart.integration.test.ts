import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import {
  candidates,
  customRoles,
  db,
  jobHiringTeam,
  jobStages,
  jobTemplates,
  jobs,
  member,
  orgImports,
  orgPeople,
  orgTags,
  orgUnits,
  user,
} from "@tryjobs/db";

import { confidentialJobOfEvent } from "@/features/jobs/confidential";
import { setJobConfidentialAction } from "@/features/jobs/confidential-actions";
import {
  jobsAccessibleToMember,
  keepMembersWithJobAccess,
  loadJobAccessTargets,
} from "@/features/jobs/member-access";
import {
  publicJobListingConditions,
  publicJobVisibilityConditions,
} from "@/features/jobs/visibility";
import {
  candidateScopeSql,
  jobScopeSql,
  type WorkspaceSearchActor,
} from "@/features/search/scope";
import type { Permission, RoleScope } from "@/features/workspaces/permissions";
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
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import { addHiringTeamMember } from "@/features/jobs/hiring-team-actions";
import { requireJobPermission } from "@/features/workspaces/permissions-server";

import {
  getOrgChartOverview,
  getOrgPeopleRoots,
  getOrgPersonFocus,
  getOrgTagFilters,
  getOrgUnitFocus,
  listOrgPeopleByLevel,
  listOrgPeopleByTag,
  searchOrgPeople,
  searchOrgUnits,
} from "./data";
import { getOrgLevelEditor } from "./levels";
import { saveOrgLevelsAction } from "./levels-actions";
import { orgReachFor, peopleBelowViewer } from "./reach";
import { jobsInMemberUnits, usersAnsweringForJobUnit } from "./scope";
import { planOrgSnapshot } from "./snapshot";
import { openConfidentialReplacementAction } from "./replacement-actions";
import { importOrgSnapshot } from "./sync";
import { listOrgTagCatalog } from "./tags";
import {
  createOrgTagAction,
  deleteOrgTagAction,
  setOrgPersonTagsAction,
  setOrgTagArchivedAction,
  updateOrgTagAction,
} from "./tags-actions";

const CHART_PERMISSIONS = [
  ...RECRUITER_PERMISSIONS,
  "jobs:create",
  "jobs:edit",
  "hiring_team:manage",
  "org_chart:view",
  "org_tags:apply",
] as const;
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

  const actor = (
    userId: string,
    scope: RoleScope,
    extra: Permission[] = [],
  ): WorkspaceSearchActor => ({
    workspaceId: fx.workspaceId,
    userId,
    permissions: [...RECRUITER_PERMISSIONS, ...extra],
    scope,
  });

  async function visibleJobs(
    userId: string,
    scope: RoleScope,
    extra: Permission[] = [],
  ): Promise<string[]> {
    const rows = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        and(
          eq(jobs.workspaceId, fx.workspaceId),
          isNull(jobs.deletedAt),
          jobScopeSql(actor(userId, scope, extra)),
        ),
      );
    return rows.map((row) => row.id).sort();
  }

  beforeAll(async () => {
    fx = await createAuthorizationFixture();
    unitRole = `unit-${randomUUID().slice(0, 8)}`;
    assignedRole = `assigned-${randomUUID().slice(0, 8)}`;
    await db.insert(customRoles).values([
      { workspaceId: fx.workspaceId, key: unitRole, name: unitRole, permissions: CHART_PERMISSIONS, scope: UNIT },
      { workspaceId: fx.workspaceId, key: assignedRole, name: assignedRole, permissions: CHART_PERMISSIONS, scope: ASSIGNED },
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
    await db.delete(orgTags).where(eq(orgTags.workspaceId, fx.workspaceId));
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

  it("keeps the chart to people who can view it", async () => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.users.none;
    ctx.roleKey = fx.roleKeys.none;
    await expect(searchOrgUnits("store")).rejects.toThrow();
    await expect(getOrgChartOverview()).rejects.toThrow();
    await expect(getOrgPersonFocus(people.sam!)).rejects.toThrow();
  });

  it("shows the whole chart to a role with access to every job", async () => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.users.full;
    ctx.roleKey = "owner";
    expect(await getOrgChartOverview()).toMatchObject({
      reach: "all",
      viewerPersonId: null,
      people: 4,
      units: 7,
    });
    const roots = await getOrgPeopleRoots();
    expect(roots.leaders.map((person) => person.name)).toEqual(["Rita Example"]);
    const sam = await getOrgPersonFocus(people.sam!);
    expect(sam?.chain.map((person) => person.name)).toEqual(["Rita Example", "Mara Example"]);
  });

  it("cuts the chart to their own store for a store manager limited to their unit", async () => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.users.plain; // Mara, Store 1
    ctx.roleKey = unitRole;

    expect(await getOrgChartOverview()).toMatchObject({
      reach: "own",
      viewerPersonId: people.mara,
      people: 2,
      units: 3,
    });

    // Her manager sits outside the store, so she is the top of what she sees.
    const roots = await getOrgPeopleRoots();
    expect(roots.leaders.map((person) => person.name)).toEqual(["Mara Example"]);
    expect(roots.leaders[0]?.reportCount).toBe(1);
    expect(roots.unattachedTotal).toBe(0);

    expect((await searchOrgPeople("example")).map((person) => person.name)).toEqual([
      "Mara Example",
      "Sam Example",
    ]);
    expect(await getOrgPersonFocus(people.rita!)).toBeNull();
    expect(await getOrgPersonFocus(people.milo!)).toBeNull();

    const self = await getOrgPersonFocus(people.mara!);
    expect(self?.chain).toEqual([]);
    expect(self?.reports.map((person) => person.name)).toEqual(["Sam Example"]);
    const sam = await getOrgPersonFocus(people.sam!);
    expect(sam?.chain.map((person) => person.name)).toEqual(["Mara Example"]);

    expect((await searchOrgUnits("store")).map((unit) => unit.name)).toEqual(["Store 1"]);
    expect((await searchOrgUnits("operations")).map((unit) => unit.trail)).toEqual([
      ["Acme", "Store 1"],
    ]);
    const top = await getOrgUnitFocus(null);
    expect(top?.children.map((unit) => unit.name)).toEqual(["Store 1"]);
    expect(await getOrgUnitFocus(units["1.s2"]!)).toBeNull();
    expect(await getOrgUnitFocus(units["1"]!)).toBeNull();
    const sales = await getOrgUnitFocus(units["1.s1.sales"]!);
    expect(sales?.trail.map((unit) => unit.name)).toEqual(["Store 1"]);
    expect(sales?.people.map((person) => person.name)).toEqual(["Sam Example"]);
  });

  it("gives a regional manager their own unit and the stores of the people below them", async () => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.users.none; // Rita
    ctx.roleKey = unitRole;
    expect(await getOrgChartOverview()).toMatchObject({ reach: "own", people: 4, units: 6 });
    const top = await getOrgUnitFocus(null);
    expect(top?.children.map((unit) => unit.name)).toEqual([
      "Head office desk",
      "Store 1",
      "Store 2",
    ]);
    expect(await getOrgUnitFocus(units["1"]!)).toBeNull();
  });

  it("gives a manager who does not lead their branch their own team and unit only", async () => {
    // Milo becomes one of four people in Store 2, with one of them under him.
    const crowded = snapshot([
      { id: "hugo", name: "Hugo Example", unitId: "1.s2.ops", managerId: "milo" },
      { id: "nina", name: "Nina Example", unitId: "1.s2.ops" },
      { id: "otto", name: "Otto Example", unitId: "1.s2" },
    ]);
    await load(crowded);
    await refreshIds();
    await link("milo", fx.users.full);
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.users.full;
    ctx.roleKey = unitRole;

    expect((await searchOrgPeople("example")).map((person) => person.name)).toEqual([
      "Hugo Example",
      "Milo Example",
    ]);
    expect(await getOrgPersonFocus(people.nina!)).toBeNull();
    expect((await getOrgUnitFocus(null))?.children.map((unit) => unit.externalId)).toEqual([
      "1.s2.ops",
    ]);
    expect(await getOrgUnitFocus(units["1.s2"]!)).toBeNull();

    // Job B sits in the branch itself: not his. In his own unit it is.
    expect(await visibleJobs(fx.users.full, UNIT)).toEqual([]);
    expect(await usersAnsweringForJobUnit(fx.workspaceId, fx.jobB)).toEqual(new Set());
    await db.update(jobs).set({ orgUnitId: units["1.s2.ops"]! }).where(eq(jobs.id, fx.jobB));
    expect(await visibleJobs(fx.users.full, UNIT)).toEqual([fx.jobB]);
    expect(await usersAnsweringForJobUnit(fx.workspaceId, fx.jobB)).toEqual(
      new Set([fx.users.full, fx.users.none]),
    );

    await db.update(jobs).set({ orgUnitId: units["1.s2"]! }).where(eq(jobs.id, fx.jobB));
    await link("milo", null);
    await db
      .delete(orgPeople)
      .where(
        and(
          eq(orgPeople.workspaceId, fx.workspaceId),
          inArray(orgPeople.externalId, ["hugo", "nina", "otto"]),
        ),
      );
  });

  it("shows nothing to a limited member who is not on the chart, whatever the role says", async () => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.users.full;
    ctx.roleKey = assignedRole;
    expect(await getOrgChartOverview()).toMatchObject({
      reach: "own",
      viewerPersonId: null,
      people: 0,
      units: 0,
    });
    expect(await searchOrgPeople("example")).toEqual([]);
    expect(await getOrgPersonFocus(people.sam!)).toBeNull();
    expect((await getOrgUnitFocus(null))?.children).toEqual([]);
  });

  it("lets a member act only on the people who report to them", async () => {
    const everyone = [people.rita!, people.mara!, people.milo!, people.sam!];
    const below = (userId: string, scope: RoleScope) =>
      peopleBelowViewer(orgReachFor(scope, fx.workspaceId, userId), everyone);
    // Mara: Sam reports to her. Not herself, not her manager, not the other store.
    expect(await below(fx.users.plain, UNIT)).toEqual(new Set([people.sam]));
    // Rita: everyone under her, through the store managers too.
    expect(await below(fx.users.none, UNIT)).toEqual(
      new Set([people.mara, people.milo, people.sam]),
    );
    // A role with access to every job acts on anyone but the member themself.
    const ALL: RoleScope = { jobAccess: "all", departments: [], regions: [] };
    expect(await below(fx.users.plain, ALL)).toEqual(
      new Set([people.rita, people.milo, people.sam]),
    );
    expect(await below(fx.users.full, ALL)).toEqual(new Set(everyone));
    expect(await below(fx.users.full, UNIT)).toEqual(new Set());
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

  describe("levels", () => {
    const as = (userId: string, roleKey: string) => {
      ctx.workspaceId = fx.workspaceId;
      ctx.userId = userId;
      ctx.roleKey = roleKey;
    };
    const REGIONS = { id: "regions", name: "Regions", titles: ["regional manager*"] };
    const STORES = { id: "stores", name: "Stores", titles: ["* manager"] };
    const names = (list: { name: string }[] | undefined) => list?.map((person) => person.name);

    it("starts from the suggested levels, for whoever may set them", async () => {
      as(fx.users.plain, unitRole);
      await expect(getOrgLevelEditor()).rejects.toThrow();
      expect(await saveOrgLevelsAction({ levels: [STORES], version: "suggested" })).toEqual({
        ok: false,
        code: "notPermitted",
      });

      as(fx.users.full, "owner");
      const editor = await getOrgLevelEditor();
      expect(editor).toMatchObject({ customized: false, version: "suggested" });
      expect(editor.levels).toEqual(editor.suggested);
      expect(names(editor.levels)?.[0]).toBe("Presidência");
      expect(editor.titles).toEqual([
        { title: "Store Manager", people: 2, withTeam: 1 },
        { title: "Regional Manager", people: 1, withTeam: 1 },
        { title: "Sales Consultant", people: 1, withTeam: 0 },
      ]);
      // None of the suggested levels knows these job titles: the chart has its old top.
      const roots = await getOrgPeopleRoots();
      expect(roots).toMatchObject({ levels: [], outsideLevels: 0 });
      expect(names(roots.leaders)).toEqual(["Rita Example"]);
    });

    it("shows the levels the workspace saved, in its order, each with its own people", async () => {
      as(fx.users.full, "owner");
      expect(
        await saveOrgLevelsAction({ levels: [REGIONS, STORES], version: "suggested" }),
      ).toEqual({ ok: true });

      const roots = await getOrgPeopleRoots();
      // Rita's title fits both rules; the more specific one keeps her.
      expect(
        roots.levels.map((level) => [level.name, level.total, names(level.people)]),
      ).toEqual([
        ["Regions", 1, ["Rita Example"]],
        ["Stores", 2, ["Mara Example", "Milo Example"]],
      ]);
      expect(roots.outsideLevels).toBe(1);
      // She has nobody above her, and the first level already says who she is.
      expect(roots.leaders).toEqual([]);

      const [rita] = roots.levels[0]!.people;
      const [mara] = roots.levels[1]!.people;
      expect(rita).toMatchObject({ place: ["Head office desk"], reportCount: 2 });
      // Both store managers sit in "Operations": the branch tells them apart.
      expect(mara).toMatchObject({ place: ["Store 1", "Operations"], reportCount: 1 });
    });

    it("shows a member limited to their part only the people in it", async () => {
      as(fx.users.plain, unitRole); // Mara, Store 1
      const roots = await getOrgPeopleRoots();
      expect(roots.levels.map((level) => [level.name, names(level.people)])).toEqual([
        ["Stores", ["Mara Example"]],
      ]);
      expect(roots.levels[0]?.total).toBe(1);
      expect(roots.leaders).toEqual([]);

      const stores = await listOrgPeopleByLevel("stores");
      expect(stores).toMatchObject({ total: 1, page: 1, pages: 1 });
      expect(names(stores?.people)).toEqual(["Mara Example"]);
      // The level exists, and says nothing about who is on it elsewhere.
      expect(await listOrgPeopleByLevel("regions")).toMatchObject({ total: 0, people: [] });
      expect(await listOrgPeopleByLevel("unknown")).toBeNull();
    });

    it("previews a crowded level and lists it whole a page at a time", async () => {
      const crowd = Array.from({ length: 70 }, (_, index) => ({
        id: `lead-${index}`,
        name: `Lead ${String(index).padStart(2, "0")}`,
        jobTitle: "Team Lead",
        unitId: "1.s2",
        managerId: "milo",
      }));
      // Abel comes first by name and is on no level, so he comes last on Rita's team.
      const abel = { id: "abel", name: "Abel Example", jobTitle: "Assistant", managerId: "rita" };
      await load(snapshot([...crowd, abel]));
      await refreshIds();
      as(fx.users.full, "owner");
      const { version } = await getOrgLevelEditor();
      expect(
        await saveOrgLevelsAction({
          levels: [REGIONS, STORES, { id: "leads", name: "Leads", titles: ["Team Lead"] }],
          version,
        }),
      ).toEqual({ ok: true });

      const leads = (await getOrgPeopleRoots()).levels[2]!;
      expect(leads.total).toBe(70);
      expect(names(leads.people)).toEqual(crowd.slice(0, 6).map((person) => person.name));
      expect(leads.people[0]).toMatchObject({ place: ["Store 2"] });

      const first = await listOrgPeopleByLevel("leads");
      expect(first).toMatchObject({ total: 70, page: 1, pages: 2 });
      const last = await listOrgPeopleByLevel("leads", 99);
      expect(last).toMatchObject({ page: 2 });
      expect([...names(first?.people)!, ...names(last?.people)!]).toEqual(names(crowd));

      const rita = await getOrgPersonFocus(people.rita!);
      expect(names(rita?.reports)).toEqual(["Mara Example", "Milo Example", "Abel Example"]);

      await db
        .delete(orgPeople)
        .where(
          and(
            eq(orgPeople.workspaceId, fx.workspaceId),
            inArray(orgPeople.externalId, [...crowd, abel].map((person) => person.id)),
          ),
        );
    });

    it("refuses a list it cannot use, and one that started from an older list", async () => {
      as(fx.users.full, "owner");
      const { version, levels } = await getOrgLevelEditor();
      expect(await saveOrgLevelsAction({ levels: [{ ...STORES, titles: [] }], version })).toEqual({
        ok: false,
        code: "invalidInput",
      });
      expect(
        await saveOrgLevelsAction({
          levels: [STORES, { ...REGIONS, name: "STORES" }],
          version,
        }),
      ).toEqual({ ok: false, code: "nameTaken" });
      expect(
        await saveOrgLevelsAction({
          levels: Array.from({ length: 21 }, (_, index) => ({ ...STORES, id: `l${index}` })),
          version,
        }),
      ).toEqual({ ok: false, code: "tooManyLevels" });
      // A tab left open since before the last save.
      expect(await saveOrgLevelsAction({ levels: [STORES], version: "suggested" })).toEqual({
        ok: false,
        code: "changedMeanwhile",
      });
      expect((await getOrgLevelEditor()).levels).toEqual(levels);
    });

    it("goes back to the suggested levels, or to none at all", async () => {
      as(fx.users.full, "owner");
      const { version } = await getOrgLevelEditor();
      expect(await saveOrgLevelsAction({ levels: [], version })).toEqual({ ok: true });
      const none = await getOrgLevelEditor();
      expect(none).toMatchObject({ customized: true, levels: [] });
      expect((await getOrgPeopleRoots()).levels).toEqual([]);

      expect(await saveOrgLevelsAction({ levels: null, version: none.version })).toEqual({
        ok: true,
      });
      expect(await getOrgLevelEditor()).toMatchObject({ customized: false, version: "suggested" });
    });
  });

  describe("people tags", () => {
    const as = (userId: string, roleKey: string) => {
      ctx.workspaceId = fx.workspaceId;
      ctx.userId = userId;
      ctx.roleKey = roleKey;
    };
    const tagIds: Record<string, string> = {};
    const tagNames = (list: { name: string }[] | undefined) => list?.map((tag) => tag.name);

    it("keeps the catalog to whoever manages tags, with one name per tag", async () => {
      as(fx.users.plain, unitRole);
      expect(await createOrgTagAction({ name: "Potential leader", tone: "success" })).toEqual({
        ok: false,
        code: "notPermitted",
      });
      await expect(listOrgTagCatalog()).rejects.toThrow();

      as(fx.users.full, "owner");
      expect(
        await createOrgTagAction({
          name: "  Potential leader ",
          description: "Ready to lead a team within a year.",
          tone: "success",
        }),
      ).toEqual({ ok: true });
      expect(await createOrgTagAction({ name: "In development", tone: "warning" })).toEqual({
        ok: true,
      });
      expect(await createOrgTagAction({ name: "POTENTIAL LEADER", tone: "neutral" })).toEqual({
        ok: false,
        code: "nameTaken",
      });
      expect(await createOrgTagAction({ name: "", tone: "neutral" })).toEqual({
        ok: false,
        code: "invalidInput",
      });
      expect(await createOrgTagAction({ name: "Odd", tone: "purple" })).toEqual({
        ok: false,
        code: "invalidInput",
      });

      const catalog = await listOrgTagCatalog();
      expect(catalog.map((tag) => [tag.name, tag.tone, tag.peopleCount])).toEqual([
        ["In development", "warning", 0],
        ["Potential leader", "success", 0],
      ]);
      for (const tag of catalog) tagIds[tag.name] = tag.id;

      expect(
        await updateOrgTagAction(tagIds["In development"]!, {
          name: "potential leader",
          tone: "warning",
        }),
      ).toEqual({ ok: false, code: "nameTaken" });
      expect(
        await updateOrgTagAction(tagIds["In development"]!, {
          name: "Developing",
          tone: "accent",
        }),
      ).toEqual({ ok: true });
      tagIds.Developing = tagIds["In development"]!;
    });

    it("lets a manager tag the people who report to them, and nobody else", async () => {
      as(fx.users.plain, unitRole); // Mara
      const leader = [tagIds["Potential leader"]!];
      expect(await setOrgPersonTagsAction({ personId: people.sam!, tagIds: leader })).toEqual({
        ok: true,
      });
      // Herself, her own manager and the other store answer the same as an unknown person.
      for (const person of [people.mara!, people.rita!, people.milo!]) {
        expect(await setOrgPersonTagsAction({ personId: person, tagIds: leader })).toEqual({
          ok: false,
          code: "personNotFound",
        });
      }
      expect(
        await setOrgPersonTagsAction({ personId: people.sam!, tagIds: [randomUUID()] }),
      ).toEqual({ ok: false, code: "tagNotFound" });
      expect(
        await setOrgPersonTagsAction({ personId: people.sam!, tagIds: ["not-an-id"] }),
      ).toEqual({ ok: false, code: "invalidInput" });

      as(fx.users.plain, assignedRole);
      expect(await setOrgPersonTagsAction({ personId: people.sam!, tagIds: [] })).toEqual({
        ok: true,
      });
      as(fx.users.plain, fx.roleKeys.none);
      expect(await setOrgPersonTagsAction({ personId: people.sam!, tagIds: leader })).toEqual({
        ok: false,
        code: "notPermitted",
      });
    });

    it("shows a person's tags only to the people above them", async () => {
      // Rita tags Mara and Sam; Mara tagged nobody yet.
      as(fx.users.none, unitRole);
      expect(
        await setOrgPersonTagsAction({
          personId: people.mara!,
          tagIds: [tagIds["Potential leader"]!, tagIds.Developing!],
        }),
      ).toEqual({ ok: true });
      expect(
        await setOrgPersonTagsAction({ personId: people.sam!, tagIds: [tagIds.Developing!] }),
      ).toEqual({ ok: true });

      // Rita, above both, sees both.
      const fromRita = await searchOrgPeople("example");
      expect(Object.fromEntries(fromRita.map((person) => [person.name, tagNames(person.tags)]))).toEqual({
        "Mara Example": ["Developing", "Potential leader"],
        "Milo Example": [],
        "Rita Example": [],
        "Sam Example": ["Developing"],
      });
      expect((await getOrgTagFilters()).map((tag) => [tag.name, tag.peopleCount])).toEqual([
        ["Developing", 2],
        ["Potential leader", 1],
      ]);

      // Mara sees Sam's tags and never her own.
      as(fx.users.plain, unitRole);
      const maraSelf = await getOrgPersonFocus(people.mara!);
      expect(maraSelf?.person.tags).toEqual([]);
      expect(maraSelf?.canTag).toBe(false);
      expect(maraSelf?.assignableTags).toEqual([]);
      expect(tagNames(maraSelf?.reports[0]?.tags)).toEqual(["Developing"]);
      const samFromMara = await getOrgPersonFocus(people.sam!);
      expect(samFromMara?.canTag).toBe(true);
      expect(tagNames(samFromMara?.assignableTags)).toEqual(["Developing", "Potential leader"]);
      expect((await getOrgTagFilters()).map((tag) => [tag.name, tag.peopleCount])).toEqual([
        ["Developing", 1],
      ]);
      const developing = await listOrgPeopleByTag(tagIds.Developing!);
      expect(developing?.people.map((person) => person.name)).toEqual(["Sam Example"]);
      expect(await listOrgPeopleByTag(tagIds["Potential leader"]!)).toBeNull();

      // Sam signs in: he leads nobody, so the chart shows him alone, without
      // the tags he carries.
      await link("sam", fx.users.full);
      as(fx.users.full, unitRole);
      const fromSam = await searchOrgPeople("example");
      expect(fromSam.map((person) => [person.name, person.tags])).toEqual([
        ["Sam Example", []],
      ]);
      expect(await getOrgPersonFocus(people.mara!)).toBeNull();
      expect(await getOrgTagFilters()).toEqual([]);
      expect(await listOrgPeopleByTag(tagIds.Developing!)).toBeNull();
      expect(
        await setOrgPersonTagsAction({ personId: people.mara!, tagIds: [] }),
      ).toEqual({ ok: false, code: "personNotFound" });
      await link("sam", null);

      // A role that sees the whole chart sees every tag, and still not its own.
      await link("rita", null);
      await link("mara", null);
      await link("mara", fx.users.full);
      as(fx.users.full, "owner");
      const fromOwner = await searchOrgPeople("example");
      expect(Object.fromEntries(fromOwner.map((person) => [person.name, tagNames(person.tags)]))).toEqual({
        "Mara Example": [],
        "Milo Example": [],
        "Rita Example": [],
        "Sam Example": ["Developing"],
      });
      await link("mara", null);
      await link("mara", fx.users.plain);
      await link("rita", fx.users.none);

      // Without the permission the tags are not read at all.
      as(fx.users.none, fx.roleKeys.full);
      await expect(searchOrgPeople("example")).rejects.toThrow();
    });

    it("keeps an archived tag on the people who carry it, and takes a deleted one from everyone", async () => {
      as(fx.users.full, "owner");
      expect(await setOrgTagArchivedAction(tagIds.Developing!, true)).toEqual({ ok: true });

      as(fx.users.plain, unitRole); // Mara
      const sam = await getOrgPersonFocus(people.sam!);
      expect(tagNames(sam?.person.tags)).toEqual(["Developing"]);
      expect(tagNames(sam?.assignableTags)).toEqual(["Potential leader"]);
      // Keeping it is fine, adding it to someone new is not.
      expect(
        await setOrgPersonTagsAction({
          personId: people.sam!,
          tagIds: [tagIds.Developing!, tagIds["Potential leader"]!],
        }),
      ).toEqual({ ok: true });
      await db.delete(orgTags).where(eq(orgTags.id, tagIds["Potential leader"]!));
      expect(
        await setOrgPersonTagsAction({ personId: people.sam!, tagIds: [] }),
      ).toEqual({ ok: true });
      expect(
        await setOrgPersonTagsAction({ personId: people.sam!, tagIds: [tagIds.Developing!] }),
      ).toEqual({ ok: false, code: "tagNotFound" });

      as(fx.users.full, "owner");
      expect((await listOrgTagCatalog()).map((tag) => [tag.name, tag.archived, tag.peopleCount])).toEqual([
        ["Developing", true, 1],
      ]);
      expect(await deleteOrgTagAction(tagIds.Developing!)).toEqual({ ok: true });
      expect(await deleteOrgTagAction(tagIds.Developing!)).toEqual({
        ok: false,
        code: "tagNotFound",
      });
      expect(await listOrgTagCatalog()).toEqual([]);
      as(fx.users.none, unitRole);
      expect((await searchOrgPeople("mara"))[0]?.tags).toEqual([]);
    });
  });

  describe("confidential jobs", () => {
    const as = (userId: string, roleKey: string) => {
      ctx.workspaceId = fx.workspaceId;
      ctx.userId = userId;
      ctx.roleKey = roleKey;
    };
    const SEE: Permission = "confidential_jobs:view";
    const EVERY_JOB: RoleScope = { jobAccess: "all", departments: [], regions: [] };
    const ENGINEERING: RoleScope = { jobAccess: "all", departments: ["Engineering"], regions: [] };
    const setConfidential = (jobId: string, confidential: boolean) =>
      db.update(jobs).set({ confidential }).where(eq(jobs.id, jobId));

    it("opens to the hiring team alone, whatever unit or department the job sits in", async () => {
      // Job A sits in Store 1 and is the only Engineering job.
      expect(await visibleJobs(fx.users.plain, ENGINEERING)).toEqual([fx.jobA]);
      await setConfidential(fx.jobA, true);

      expect(await visibleJobs(fx.users.plain, UNIT)).toEqual([]);
      expect(await visibleJobs(fx.users.none, UNIT)).toEqual(
        [fx.jobB, fx.jobUnassignedEmpty].sort(),
      );
      expect(await visibleJobs(fx.users.plain, ENGINEERING)).toEqual([]);
      // Access to every job does not include it; the permission does.
      expect(await visibleJobs(fx.users.plain, EVERY_JOB)).not.toContain(fx.jobA);
      expect(await visibleJobs(fx.users.plain, EVERY_JOB)).toContain(fx.jobB);
      expect(await visibleJobs(fx.users.plain, EVERY_JOB, [SEE])).toContain(fx.jobA);
      expect(await visibleJobs(fx.users.plain, UNIT, [SEE])).toEqual([fx.jobA]);

      // Its only-there candidate is hidden with it; the one also on job B is not.
      const visibleCandidates = async (extra: Permission[]) =>
        new Set(
          (
            await db
              .select({ id: candidates.id })
              .from(candidates)
              .where(
                and(
                  eq(candidates.workspaceId, fx.workspaceId),
                  candidateScopeSql(actor(fx.users.plain, EVERY_JOB, extra), candidates.id),
                ),
              )
          ).map((row) => row.id),
        );
      expect(await visibleCandidates([])).toEqual(new Set([fx.candidateB, fx.candidateAB]));
      expect(await visibleCandidates([SEE])).toContain(fx.candidateA);

      as(fx.users.plain, unitRole);
      await expect(requireJobPermission("jobs:view", fx.jobA)).rejects.toThrow();
      const targets = await loadJobAccessTargets(fx.workspaceId, [fx.jobA, fx.jobB]);
      const target = targets.find((job) => job.id === fx.jobA)!;
      expect(target.confidential).toBe(true);
      expect(
        await jobsAccessibleToMember({
          workspaceId: fx.workspaceId,
          userId: fx.users.plain,
          permission: "jobs:view",
          targets,
        }),
      ).toEqual(new Set());
      expect(await usersAnsweringForJobUnit(fx.workspaceId, fx.jobA)).toEqual(
        new Set([fx.users.plain, fx.users.none]),
      );
      const everyone = [fx.users.plain, fx.users.none, fx.users.full];
      expect(
        await keepMembersWithJobAccess({ workspaceId: fx.workspaceId, job: target, userIds: everyone }),
      ).toEqual([]);

      // On the hiring team, the same member is back in, by every road.
      await db.insert(jobHiringTeam).values({
        workspaceId: fx.workspaceId,
        jobId: fx.jobA,
        userId: fx.users.plain,
        role: "recruiter",
      });
      expect(await visibleJobs(fx.users.plain, UNIT)).toEqual([fx.jobA]);
      expect(await visibleJobs(fx.users.plain, ENGINEERING)).toEqual([fx.jobA]);
      await expect(requireJobPermission("jobs:view", fx.jobA)).resolves.toBeTruthy();
      expect(
        await keepMembersWithJobAccess({ workspaceId: fx.workspaceId, job: target, userIds: everyone }),
      ).toEqual([fx.users.plain]);

      await db
        .delete(jobHiringTeam)
        .where(and(eq(jobHiringTeam.jobId, fx.jobA), eq(jobHiringTeam.userId, fx.users.plain)));
      await setConfidential(fx.jobA, false);
      expect(await visibleJobs(fx.users.plain, UNIT)).toEqual([fx.jobA]);
    });

    it("recognises an event of a confidential job, however the payload names the job", async () => {
      await setConfidential(fx.jobA, true);
      const found = async (data: Record<string, unknown>, workspaceId = fx.workspaceId) =>
        (await confidentialJobOfEvent(workspaceId, data))?.id ?? null;

      expect(await found({ job: { id: fx.jobA, title: "x" } })).toBe(fx.jobA);
      expect(await found({ jobId: fx.jobA })).toBe(fx.jobA);
      expect(await found({ application: { id: fx.applicationAB.onA } })).toBe(fx.jobA);
      expect(await found({ application: { jobId: fx.jobA } })).toBe(fx.jobA);
      expect(await found({ interview: { applicationId: fx.applicationAB.onA } })).toBe(fx.jobA);
      expect(await found({ offer: { jobId: fx.jobA } })).toBe(fx.jobA);
      expect(await found({ scorecard: { applicationId: fx.applicationAB.onA } })).toBe(fx.jobA);
      // One confidential job among several is enough.
      expect(await found({ jobId: fx.jobB, application: { id: fx.applicationAB.onA } })).toBe(fx.jobA);

      expect(await found({ job: { id: fx.jobB } })).toBeNull();
      expect(await found({ application: { id: fx.applicationAB.onB } })).toBeNull();
      expect(await found({ candidate: { id: fx.candidateA } })).toBeNull();
      expect(await found({})).toBeNull();
      expect(await found({ jobId: "not-an-id" })).toBeNull();
      // Another workspace cannot ask about this one's jobs.
      expect(
        await found({ job: { id: fx.jobA } }, fx.otherWorkspaceCandidate.workspaceId),
      ).toBeNull();
      await setConfidential(fx.jobA, false);
      expect(await found({ job: { id: fx.jobA } })).toBeNull();
    });

    it("stays out of every public list and still answers at its own address", async () => {
      const ids = async (condition: ReturnType<typeof publicJobListingConditions>) =>
        (
          await db
            .select({ id: jobs.id })
            .from(jobs)
            .where(and(eq(jobs.workspaceId, fx.workspaceId), condition))
        ).map((row) => row.id);
      expect(await ids(publicJobListingConditions())).toContain(fx.jobB);
      await setConfidential(fx.jobB, true);
      expect(await ids(publicJobListingConditions())).not.toContain(fx.jobB);
      expect(await ids(publicJobVisibilityConditions())).toContain(fx.jobB);
      await setConfidential(fx.jobB, false);
    });

    it("opens a replacement from the chart as a confidential draft in the person's unit", async () => {
      as(fx.users.plain, unitRole); // Mara
      // Herself, her manager and the other store answer like an unknown person.
      for (const person of [people.mara!, people.rita!, people.milo!]) {
        expect(await openConfidentialReplacementAction({ personId: person })).toEqual({
          ok: false,
          code: "personNotFound",
        });
      }
      as(fx.users.plain, fx.roleKeys.full); // no jobs:create
      expect(await openConfidentialReplacementAction({ personId: people.sam! })).toEqual({
        ok: false,
        code: "notPermitted",
      });

      as(fx.users.plain, unitRole);
      const opened = await openConfidentialReplacementAction({ personId: people.sam! });
      if (!opened.ok) throw new Error(opened.code);
      const load = async () =>
        (await db.select().from(jobs).where(eq(jobs.id, opened.jobId)))[0]!;
      const job = await load();
      expect(job).toMatchObject({
        title: "Sales Consultant",
        status: "draft",
        confidential: true,
        orgUnitId: units["1.s1.sales"],
        replacesPersonId: people.sam,
        createdById: fx.users.plain,
      });
      // The address cannot be worked out from the title.
      expect(job.slug).toMatch(/^sales-consultant-[0-9a-f]{12}$/);

      // Mara opened it and Rita is her manager: both are on its team, nobody else.
      const team = await db
        .select({ userId: jobHiringTeam.userId, role: jobHiringTeam.role })
        .from(jobHiringTeam)
        .where(eq(jobHiringTeam.jobId, job.id));
      expect(new Map(team.map((row) => [row.userId, row.role]))).toEqual(
        new Map([
          [fx.users.plain, "recruiter"],
          [fx.users.none, "hiring_manager"],
        ]),
      );
      expect(await visibleJobs(fx.users.plain, UNIT)).toEqual([fx.jobA, job.id].sort());
      expect(await visibleJobs(fx.users.none, UNIT)).toContain(job.id);
      expect(await visibleJobs(fx.users.full, EVERY_JOB)).not.toContain(job.id);
      expect(await visibleJobs(fx.users.full, EVERY_JOB, [SEE])).toContain(job.id);

      // Sam, the person replaced, signs in: nothing opens it to him.
      await link("sam", fx.users.full);
      expect(await visibleJobs(fx.users.full, EVERY_JOB, [SEE])).not.toContain(job.id);
      as(fx.users.full, "owner");
      await expect(requireJobPermission("jobs:view", job.id)).rejects.toThrow();
      await db.insert(jobHiringTeam).values({
        workspaceId: fx.workspaceId,
        jobId: job.id,
        userId: fx.users.full,
        role: "recruiter",
      });
      await expect(requireJobPermission("jobs:view", job.id)).rejects.toThrow();
      const [target] = await loadJobAccessTargets(fx.workspaceId, [job.id]);
      expect(
        await keepMembersWithJobAccess({
          workspaceId: fx.workspaceId,
          job: target!,
          userIds: [fx.users.plain, fx.users.none, fx.users.full],
        }),
      ).toEqual([fx.users.plain, fx.users.none]);
      await db
        .delete(jobHiringTeam)
        .where(and(eq(jobHiringTeam.jobId, job.id), eq(jobHiringTeam.userId, fx.users.full)));
      as(fx.users.plain, unitRole);
      expect(
        await addHiringTeamMember({
          jobId: job.id,
          userId: fx.users.full,
          role: "recruiter",
        }),
      ).toMatchObject({ success: false, code: "replacedPersonOnTeam" });
      await link("sam", null);

      // A colleague of Sam's holds the permission, and it does not reach this job.
      await db.insert(orgPeople).values({
        workspaceId: fx.workspaceId,
        externalId: "cora",
        name: "Cora Example",
        unitId: units["1.s1.sales"]!,
        managerId: people.mara!,
        memberId: members[fx.users.full]!,
      });
      expect(await visibleJobs(fx.users.full, EVERY_JOB, [SEE])).not.toContain(job.id);
      await db
        .delete(orgPeople)
        .where(and(eq(orgPeople.workspaceId, fx.workspaceId), eq(orgPeople.externalId, "cora")));

      as(fx.users.plain, unitRole);
      const fromMara = await getOrgPersonFocus(people.sam!);
      expect(fromMara?.canReplace).toBe(true);
      expect(fromMara?.replacements).toEqual([
        { jobId: job.id, title: "Sales Consultant", status: "draft", confidential: true },
      ]);
      as(fx.users.none, unitRole);
      const fromRita = await getOrgPersonFocus(people.sam!);
      expect(fromRita?.canReplace).toBe(true);
      expect(fromRita?.replacements.map((row) => row.jobId)).toEqual([job.id]);
      // Off the team, she is out: her unit and her place above Sam do not open it.
      await db
        .delete(jobHiringTeam)
        .where(and(eq(jobHiringTeam.jobId, job.id), eq(jobHiringTeam.userId, fx.users.none)));
      expect((await getOrgPersonFocus(people.sam!))?.replacements).toEqual([]);
      expect(
        await setJobConfidentialAction({ jobId: job.id, confidential: false }),
      ).toEqual({ ok: false, code: "notPermitted" });

      // Mara lifts it: the job follows the unit again, and keeps its address.
      as(fx.users.plain, unitRole);
      expect(await setJobConfidentialAction({ jobId: job.id, confidential: false })).toEqual({
        ok: true,
      });
      expect((await load()).slug).toBe(job.slug);
      expect(await visibleJobs(fx.users.none, UNIT)).toContain(job.id);

      // Rita makes it confidential again: she joins the team, and the address changes.
      as(fx.users.none, unitRole);
      expect(await setJobConfidentialAction({ jobId: job.id, confidential: true })).toEqual({
        ok: true,
      });
      const again = await load();
      expect(again.confidential).toBe(true);
      expect(again.slug).not.toBe(job.slug);
      expect(again.slug).toMatch(/^sales-consultant-[0-9a-f]{12}$/);
      expect(await visibleJobs(fx.users.none, UNIT)).toContain(job.id);
      expect((await getOrgPersonFocus(people.sam!))?.replacements.map((row) => row.jobId)).toEqual([
        job.id,
      ]);

      await db.update(jobs).set({ deletedAt: new Date() }).where(eq(jobs.id, job.id));
      expect((await getOrgPersonFocus(people.sam!))?.replacements).toEqual([]);
    });

    it("fills a replacement in from a job template, under the person's own title", async () => {
      const stages = [
        { name: "New", kind: "applied", color: "#112233" },
        { name: "Store visit", kind: "interview", color: "#445566" },
        { name: "Signed", kind: "hired", color: "#778899" },
      ];
      const [template] = await db
        .insert(jobTemplates)
        .values({
          workspaceId: fx.workspaceId,
          name: "Seller (store)",
          title: "Seller",
          department: "Sales",
          content: { description: "<p>Serve our customers.</p>", location: "Springfield", workplaceType: "onsite" },
          stages,
        })
        .returning({ id: jobTemplates.id });

      as(fx.users.plain, unitRole); // Mara
      const opened = await openConfidentialReplacementAction({ personId: people.sam!, templateId: template!.id });
      if (!opened.ok) throw new Error(opened.code);
      const [job] = await db.select().from(jobs).where(eq(jobs.id, opened.jobId));
      expect(job).toMatchObject({
        title: "Sales Consultant",
        department: "Sales",
        description: "<p>Serve our customers.</p>",
        location: "Springfield",
        workplaceType: "onsite",
        status: "draft",
        confidential: true,
        orgUnitId: units["1.s1.sales"],
        replacesPersonId: people.sam,
      });
      expect(job!.slug).toMatch(/^sales-consultant-[0-9a-f]{12}$/);
      expect(
        await db
          .select({ name: jobStages.name, kind: jobStages.kind, color: jobStages.color })
          .from(jobStages)
          .where(eq(jobStages.jobId, job!.id))
          .orderBy(asc(jobStages.order)),
      ).toEqual(stages);

      await db.delete(jobs).where(eq(jobs.id, job!.id));
      await db.delete(jobTemplates).where(eq(jobTemplates.id, template!.id));
    });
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
    // Linked, and not the leader of Store 2: only the units of their own team.
    await db.update(jobs).set({ orgUnitId: units["1.s2.ops"]! }).where(eq(jobs.id, fx.jobB));
    expect(await visibleJobs(fx.users.full, UNIT)).toEqual([fx.jobB, fx.jobDraft].sort());
  });
});
