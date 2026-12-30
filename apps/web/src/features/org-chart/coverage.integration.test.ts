import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, isNull } from "drizzle-orm";

import {
  auditLogs,
  customRoles,
  db,
  jobs,
  member,
  orgCoverage,
  orgImports,
  orgPeople,
  orgUnits,
  user,
} from "@tryjobs/db";

import { jobScopeSql } from "@/features/search/scope";
import type { Permission, RoleScope } from "@/features/workspaces/permissions";
import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

const ctx = vi.hoisted(() => ({ workspaceId: "", userId: "", roleKey: "owner" }));

vi.mock("@/features/workspaces/context", () => ({
  getWorkspaceContext: vi.fn(async () => ({
    organization: { id: ctx.workspaceId, name: "Acme", slug: "acme" },
    user: { id: ctx.userId, email: "actor@example.test", name: "Actor", image: null },
    membership: { id: "member", role: ctx.roleKey },
    role: ctx.roleKey,
    roleKey: ctx.roleKey,
    session: {},
  })),
  getWorkspaceContextOrNull: vi.fn(async () => null),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import { getMemberCoverage, listMemberChartNotes, searchCoverageTargets } from "./coverage";
import type { MemberChartNote } from "./coverage-shared";
import {
  addMemberCoverageAction,
  getMemberCoverageAction,
  removeMemberCoverageAction,
  searchCoverageTargetsAction,
} from "./coverage-actions";
import { getOrgChartOverview, getOrgPeopleRoots, getOrgPersonFocus, searchOrgPeople } from "./data";
import { orgReachFor, peopleBelowViewer, viewerServesChart } from "./reach";
import { jobsInMemberUnits, usersAnsweringForJobUnit } from "./scope";
import { planOrgSnapshot } from "./snapshot";
import { importOrgSnapshot } from "./sync";

const UNIT: RoleScope = { jobAccess: "unit", departments: [], regions: [] };
const ALL: RoleScope = { jobAccess: "all", departments: [], regions: [] };

const PARTNER_PERMISSIONS: Permission[] = [
  "jobs:view",
  "candidates:view",
  "org_chart:view",
  "org_tags:apply",
  "confidential_jobs:view",
];
const LEAD_PERMISSIONS: Permission[] = [
  ...PARTNER_PERMISSIONS,
  "members:read",
  "org_coverage:manage",
];

/**
 * A synthetic company with everyone's office in one branch:
 *
 *   Acme (company)
 *   ├─ Head office (branch) ─ Operations: Dora (director), Rita and Theo (regionals)
 *   │                       └ HR: Hana (HR lead), Bea and Bruno (HR partners)
 *   ├─ Store 1 (branch) ← Mara manages, Sam sells      ┐ under Rita
 *   ├─ Store 2 (branch) ← Milo manages                 ┘
 *   ├─ Store 3 (branch) ← Nora manages                   under Theo
 *   └─ Warehouse (branch) ← Carl manages, Cleo picks, and Remy recruits there for HR
 */
function company(change: { store3?: string; rita?: boolean } = {}) {
  const { store3 = "theo", rita = true } = change;
  const people = [
    { id: "dora", name: "Dora Example", jobTitle: "Operations Director", unitId: "1.hq.ops" },
    { id: "rita", name: "Rita Example", jobTitle: "Regional Manager", unitId: "1.hq.ops", managerId: "dora" },
    { id: "theo", name: "Theo Example", jobTitle: "Regional Manager", unitId: "1.hq.ops", managerId: "dora" },
    { id: "hana", name: "Hana Example", jobTitle: "HR Lead", unitId: "1.hq.hr" },
    { id: "bea", name: "Bea Example", jobTitle: "HR Partner", unitId: "1.hq.hr", managerId: "hana" },
    { id: "bruno", name: "Bruno Example", jobTitle: "HR Partner", unitId: "1.hq.hr", managerId: "hana" },
    { id: "mara", name: "Mara Example", jobTitle: "Store Manager", unitId: "1.s1.ops", managerId: "rita" },
    { id: "sam", name: "Sam Example", jobTitle: "Sales Consultant", unitId: "1.s1.sales", managerId: "mara" },
    { id: "milo", name: "Milo Example", jobTitle: "Store Manager", unitId: "1.s2.ops", managerId: "rita" },
    { id: "nora", name: "Nora Example", jobTitle: "Store Manager", unitId: "1.s3.ops", managerId: store3 },
    { id: "carl", name: "Carl Example", jobTitle: "Warehouse Manager", unitId: "1.dc.floor", managerId: "dora" },
    { id: "cleo", name: "Cleo Example", jobTitle: "Picker", unitId: "1.dc.floor", managerId: "carl" },
    { id: "remy", name: "Remy Example", jobTitle: "Recruiter", unitId: "1.dc.hr", managerId: "hana" },
  ];
  return {
    source: "Synthetic",
    units: [
      { id: "1", name: "Acme" },
      { id: "1.hq", parentId: "1", name: "Head office", kind: "branch" },
      { id: "1.hq.ops", parentId: "1.hq", name: "Operations" },
      { id: "1.hq.hr", parentId: "1.hq", name: "HR" },
      { id: "1.s1", parentId: "1", name: "Store 1", kind: "branch" },
      { id: "1.s1.ops", parentId: "1.s1", name: "Operations" },
      { id: "1.s1.sales", parentId: "1.s1", name: "Sales" },
      { id: "1.s2", parentId: "1", name: "Store 2", kind: "branch" },
      { id: "1.s2.ops", parentId: "1.s2", name: "Operations" },
      { id: "1.s3", parentId: "1", name: "Store 3", kind: "branch" },
      { id: "1.s3.ops", parentId: "1.s3", name: "Operations" },
      { id: "1.dc", parentId: "1", name: "Warehouse", kind: "branch" },
      { id: "1.dc.floor", parentId: "1.dc", name: "Floor" },
      { id: "1.dc.hr", parentId: "1.dc", name: "People desk" },
    ],
    people: people.filter((person) => rita || person.id !== "rita"),
  };
}

const PLACES = {
  store1: "1.s1.sales",
  store2: "1.s2",
  store3: "1.s3.ops",
  warehouse: "1.dc.floor",
  peopleDesk: "1.dc.hr",
  hrOffice: "1.hq.hr",
  opsOffice: "1.hq.ops",
} as const;
type Place = keyof typeof PLACES;

/** Members of the workspace. `lee` leads the partners and is on no chart. */
const MEMBERS = {
  bea: "partner",
  bruno: "partner",
  remy: "partner",
  mara: "partner",
  lee: "lead",
  ada: "admin",
  max: "recruiter",
} as const;
type MemberKey = keyof typeof MEMBERS;

describe.skipIf(!runPipelineIntegration)("areas members serve (database)", () => {
  let fx: PipelineFixture;
  const tag = randomUUID().slice(0, 8);
  const roles = { partner: `partner-${tag}`, lead: `lead-${tag}` };
  const units: Record<string, string> = {};
  const people: Record<string, string> = {};
  const users = {} as Record<MemberKey, string>;
  const memberIds = {} as Record<MemberKey, string>;
  const jobIds = {} as Record<Place, string>;

  async function load(input: unknown) {
    const planned = planOrgSnapshot(input);
    if (!planned.ok) throw new Error(planned.error.code);
    await importOrgSnapshot({ workspaceId: fx.workspaceId, actorId: null, plan: planned.plan });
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

  /** Give `who` exactly this to serve, by the keys of the synthetic chart. */
  async function serve(who: MemberKey, ...keys: string[]) {
    await db.delete(orgCoverage).where(eq(orgCoverage.memberId, memberIds[who]));
    for (const key of keys) {
      await db.insert(orgCoverage).values({
        workspaceId: fx.workspaceId,
        memberId: memberIds[who],
        personId: people[key] ?? null,
        unitId: people[key] ? null : units[key]!,
      });
    }
  }

  async function visible(
    who: MemberKey,
    permissions: Permission[] = PARTNER_PERMISSIONS,
  ): Promise<Place[]> {
    const rows = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        and(
          eq(jobs.workspaceId, fx.workspaceId),
          isNull(jobs.deletedAt),
          jobScopeSql({ workspaceId: fx.workspaceId, userId: users[who], permissions, scope: UNIT }),
        ),
      );
    const seen = new Set(rows.map((row) => row.id));
    return (Object.keys(PLACES) as Place[]).filter((place) => seen.has(jobIds[place]));
  }

  const actsOn = async (who: MemberKey, scope = UNIT) => {
    const below = await peopleBelowViewer(
      orgReachFor(scope, fx.workspaceId, users[who]),
      Object.values(people),
    );
    return Object.keys(people)
      .filter((key) => below.has(people[key]!))
      .sort();
  };

  const as = (who: MemberKey) => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = users[who];
    ctx.roleKey = { partner: roles.partner, lead: roles.lead, admin: "admin", recruiter: "recruiter" }[
      MEMBERS[who]
    ];
  };

  /** The roles limited to a part of the chart, as the members page hands them over. */
  const limitedRoles = (jobTitles: { partner?: string[]; lead?: string[] } = {}) => [
    { key: roles.partner, scope: UNIT, jobTitles: jobTitles.partner ?? [] },
    { key: roles.lead, scope: UNIT, jobTitles: jobTitles.lead ?? [] },
  ];
  const listed = (who: MemberKey, status = "active") => ({
    id: memberIds[who],
    role: { partner: roles.partner, lead: roles.lead }[MEMBERS[who] as string] ?? MEMBERS[who],
    status,
  });
  const noted = (who: MemberKey, note: Partial<MemberChartNote>) => ({
    [memberIds[who]]: { area: null, left: false, suggestedRole: null, ...note },
  });

  beforeAll(async () => {
    fx = await createPipelineFixture();
    await db.insert(customRoles).values([
      { workspaceId: fx.workspaceId, key: roles.partner, name: "HR partner", permissions: PARTNER_PERMISSIONS, scope: UNIT },
      { workspaceId: fx.workspaceId, key: roles.lead, name: "HR partner lead", permissions: LEAD_PERMISSIONS, scope: UNIT },
    ]);
    for (const [key, kind] of Object.entries(MEMBERS) as [MemberKey, string][]) {
      users[key] = `${key}-${tag}`;
      memberIds[key] = `member-${key}-${tag}`;
      await db.insert(user).values({
        id: users[key],
        name: key,
        email: `${users[key]}@example.test`,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await db.insert(member).values({
        id: memberIds[key],
        organizationId: fx.workspaceId,
        userId: users[key],
        role: { partner: roles.partner, lead: roles.lead }[kind] ?? kind,
        createdAt: new Date(),
      });
    }
    await load(company());
    for (const key of ["bea", "bruno", "remy", "mara"] as const) {
      await db
        .update(orgPeople)
        .set({ memberId: memberIds[key] })
        .where(eq(orgPeople.id, people[key]!));
    }
    for (const place of Object.keys(PLACES) as Place[]) {
      const { jobId } = await fx.addJob();
      jobIds[place] = jobId;
      await db.update(jobs).set({ orgUnitId: units[PLACES[place]]! }).where(eq(jobs.id, jobId));
    }
  });

  afterAll(async () => {
    if (!fx) return;
    await db.delete(orgImports).where(eq(orgImports.workspaceId, fx.workspaceId));
    await db.delete(orgPeople).where(eq(orgPeople.workspaceId, fx.workspaceId));
    await db.update(jobs).set({ orgUnitId: null }).where(eq(jobs.workspaceId, fx.workspaceId));
    await db.delete(orgUnits).where(eq(orgUnits.workspaceId, fx.workspaceId));
    await fx.cleanup();
    await db.delete(user).where(inArray(user.id, Object.values(users)));
  });

  describe("what serving opens", () => {
    it("gives an HR partner the stores of the regional managers they serve", async () => {
      await serve("bea");
      expect(await visible("bea")).toEqual(["hrOffice"]);
      await serve("bea", "rita");
      expect(await visible("bea")).toEqual(["store1", "store2", "hrOffice", "opsOffice"]);
      await serve("bea", "rita", "theo");
      expect(await visible("bea")).toEqual(["store1", "store2", "store3", "hrOffice", "opsOffice"]);
      // Their colleague serves nobody and keeps seeing only their own office.
      expect(await visible("bruno")).toEqual(["hrOffice"]);
    });

    it("gives a recruiter the warehouse they serve and nothing else", async () => {
      await serve("remy");
      expect(await visible("remy")).toEqual(["peopleDesk"]);
      await serve("remy", "1.dc");
      expect(await visible("remy")).toEqual(["warehouse", "peopleDesk"]);
    });

    it("works for a member who is on no chart, and stops when they are suspended", async () => {
      await serve("lee");
      expect(await visible("lee")).toEqual([]);
      await serve("lee", "rita", "1.s3");
      expect(await visible("lee")).toEqual(["store1", "store2", "store3", "opsOffice"]);
      await db.update(member).set({ status: "suspended" }).where(eq(member.id, memberIds.lee));
      expect(await visible("lee")).toEqual([]);
      expect(await actsOn("lee")).toEqual([]);
      await db.update(member).set({ status: "active" }).where(eq(member.id, memberIds.lee));
    });

    it("follows the chart: a store that changes hands changes partner with it", async () => {
      await serve("bea", "rita");
      await serve("bruno", "theo");
      await load(company({ store3: "rita" }));
      expect(await visible("bea")).toContain("store3");
      expect(await visible("bruno")).not.toContain("store3");
      await load(company());
      expect(await visible("bea")).not.toContain("store3");
      expect(await visible("bruno")).toContain("store3");
    });

    it("opens nothing for a unit that left the chart, until it is back", async () => {
      await serve("lee", "1.dc");
      const lee = orgReachFor(UNIT, fx.workspaceId, users.lee);
      const answersForWarehouse = async () =>
        (await usersAnsweringForJobUnit(fx.workspaceId, jobIds.warehouse)).has(users.lee);
      expect(await visible("lee")).toEqual(["warehouse", "peopleDesk"]);
      expect(await actsOn("lee")).toEqual(["carl", "cleo", "remy"]);
      expect([await answersForWarehouse(), await viewerServesChart(lee)]).toEqual([true, true]);

      const chart = company();
      await load({
        ...chart,
        units: chart.units.filter((unit) => !unit.id.startsWith("1.dc")),
        people: chart.people.filter((person) => !person.unitId.startsWith("1.dc")),
      });
      expect(await visible("lee")).toEqual([]);
      expect(await actsOn("lee")).toEqual([]);
      expect([await answersForWarehouse(), await viewerServesChart(lee)]).toEqual([false, false]);
      as("ada");
      expect(
        await listMemberChartNotes(limitedRoles(), [
          { id: memberIds.lee, role: roles.lead, status: "active" },
        ]),
      ).toEqual(noted("lee", { area: { served: 1, gone: 1, nowhere: true } }));

      await load(company());
      expect(await visible("lee")).toEqual(["warehouse", "peopleDesk"]);
      expect(await answersForWarehouse()).toBe(true);
    });

    it("answers the same for one job, for many jobs and for every member at once", async () => {
      await serve("bea", "rita");
      await serve("bruno", "theo", "1.dc.floor");
      await serve("remy", "1.dc");
      await serve("lee", "dora");
      const everyone = Object.keys(MEMBERS) as MemberKey[];
      const seenBy = new Map<MemberKey, Set<string>>();
      for (const who of everyone) {
        seenBy.set(
          who,
          await jobsInMemberUnits(fx.workspaceId, users[who], Object.values(jobIds)),
        );
      }
      for (const place of Object.keys(PLACES) as Place[]) {
        const answering = await usersAnsweringForJobUnit(fx.workspaceId, jobIds[place]);
        expect(
          everyone.filter((who) => answering.has(users[who])),
          place,
        ).toEqual(everyone.filter((who) => seenBy.get(who)!.has(jobIds[place])));
      }
      // The director leads every store and the warehouse, and the office they sit in.
      expect(await visible("lee")).toEqual([
        "store1",
        "store2",
        "store3",
        "warehouse",
        "peopleDesk",
        "opsOffice",
      ]);
    });

    it("opens the confidential jobs of the area, never the ones about a colleague", async () => {
      await serve("bea", "rita", "1.hq");
      const quiet = async (place: Place, replaces: string) =>
        db
          .update(jobs)
          .set({ confidential: true, replacesPersonId: people[replaces]! })
          .where(eq(jobs.id, jobIds[place]));
      await quiet("store1", "mara");
      await quiet("hrOffice", "bruno");
      expect(await visible("bea")).toEqual(["store1", "store2", "opsOffice"]);
      const without = PARTNER_PERMISSIONS.filter((key) => key !== "confidential_jobs:view");
      expect(await visible("bea", without)).toEqual(["store2", "opsOffice"]);
      // The person being replaced does not see it, permission or not.
      expect(await visible("mara")).toEqual([]);
      await db
        .update(jobs)
        .set({ confidential: false, replacesPersonId: null })
        .where(eq(jobs.workspaceId, fx.workspaceId));
    });
  });

  describe("on the chart", () => {
    it("shows the partner the regions they serve, and says when a member serves nothing", async () => {
      as("lee");
      await serve("lee");
      expect(await getOrgChartOverview()).toMatchObject({ reach: "own", people: 0, servesChart: false });
      await serve("lee", "rita");
      // Rita, two store managers and one salesperson.
      expect(await getOrgChartOverview()).toMatchObject({ people: 4, servesChart: true });
      expect((await getOrgPeopleRoots()).leaders.map((person) => person.name)).toEqual(["Rita Example"]);
      expect((await searchOrgPeople("example")).map((person) => person.name)).toEqual([
        "Mara Example",
        "Milo Example",
        "Rita Example",
        "Sam Example",
      ]);
      expect(await getOrgPersonFocus(people.nora!)).toBeNull();
      expect(await getOrgPersonFocus(people.rita!)).toMatchObject({ canAct: false, canTag: false });
      expect(await getOrgPersonFocus(people.mara!)).toMatchObject({ canAct: true, canTag: true });
    });

    it("lets them act below the people they serve and inside the units they serve", async () => {
      await serve("bea", "rita");
      expect(await actsOn("bea")).toEqual(["mara", "milo", "sam"]);
      await serve("remy", "1.dc");
      expect(await actsOn("remy")).toEqual(["carl", "cleo"]);
    });

    it("never lets them act on themself, their own managers or a colleague", async () => {
      // The whole head office: their own lead and their desk neighbour sit there.
      await serve("bea", "1.hq");
      expect(await actsOn("bea")).toEqual(["dora", "rita", "theo"]);
      await serve("bea", "hana");
      expect(await actsOn("bea")).toEqual([]);
      await serve("bea");
      expect(await actsOn("bea")).toEqual([]);
    });
  });

  describe("who sets it", () => {
    const entriesOf = async (who: MemberKey) => {
      const result = await getMemberCoverage(memberIds[who]);
      if (!result.ok) throw new Error(result.code);
      return result.entries;
    };
    const add = (who: MemberKey, kind: "person" | "unit", key: string) =>
      addMemberCoverageAction({
        memberId: memberIds[who],
        kind,
        targetId: (kind === "person" ? people : units)[key]!,
      });

    it("lets an admin give and take, once each, and records both", async () => {
      as("ada");
      await serve("bea");
      expect(await add("bea", "person", "rita")).toEqual({ ok: true });
      expect(await add("bea", "person", "rita")).toEqual({ ok: true });
      expect(await add("bea", "unit", "1.dc")).toEqual({ ok: true });
      const entries = await entriesOf("bea");
      expect(entries.map((entry) => entry.target)).toEqual([
        expect.objectContaining({ kind: "person", name: "Rita Example", detail: "Regional Manager", branches: 2, people: 3 }),
        expect.objectContaining({ kind: "unit", name: "Warehouse", detail: "Acme", branches: 1, people: 3 }),
      ]);
      expect(await visible("bea")).toEqual([
        "store1",
        "store2",
        "warehouse",
        "peopleDesk",
        "hrOffice",
        "opsOffice",
      ]);

      expect(await removeMemberCoverageAction(entries[0]!.id)).toEqual({ ok: true });
      expect(await removeMemberCoverageAction(entries[0]!.id)).toEqual({ ok: false, code: "targetNotFound" });
      expect(await visible("bea")).toEqual(["warehouse", "peopleDesk", "hrOffice"]);
      const log = await db
        .select({ action: auditLogs.action, severity: auditLogs.severity })
        .from(auditLogs)
        .where(
          and(eq(auditLogs.workspaceId, fx.workspaceId), eq(auditLogs.resourceId, memberIds.bea)),
        );
      expect(log.map((row) => row.action).sort()).toEqual([
        "org_coverage.added",
        "org_coverage.added",
        "org_coverage.removed",
      ]);
      expect(new Set(log.map((row) => row.severity))).toEqual(new Set(["warning"]));
    });

    it("keeps it from roles without the permission", async () => {
      await serve("bea", "rita");
      for (const who of ["bea", "max"] as const) {
        as(who);
        expect(await add("bruno", "person", "theo")).toEqual({ ok: false, code: "notPermitted" });
        expect(await searchCoverageTargetsAction("regional")).toEqual([]);
        expect(await getMemberCoverageAction(memberIds.bea)).toEqual({ ok: false, code: "notPermitted" });
      }
    });

    it("lets a lead hand out only what they serve themselves, to members below them", async () => {
      as("lee");
      await serve("bea");
      await serve("lee", "rita", "1.hq");

      expect(await add("bea", "person", "rita")).toEqual({ ok: true });
      expect(await add("bea", "person", "mara")).toEqual({ ok: true });
      expect(await add("bea", "unit", "1.s1")).toEqual({ ok: true });
      expect(await add("bea", "unit", "1.hq.hr")).toEqual({ ok: true });
      // Another region, and a store in it.
      expect(await add("bea", "person", "nora")).toEqual({ ok: false, code: "targetNotFound" });
      expect(await add("bea", "unit", "1.s3")).toEqual({ ok: false, code: "targetNotFound" });
      // The director sits in the head office the lead serves, so the lead sees
      // them, but answers for every store: more than the lead has to give.
      expect((await searchOrgPeople("dora")).map((person) => person.name)).toEqual(["Dora Example"]);
      expect(await add("bea", "person", "dora")).toEqual({ ok: false, code: "targetNotFound" });
      expect((await searchCoverageTargets("example")).map((target) => target.name)).toEqual([
        "Mara Example",
        "Rita Example",
      ]);
      expect((await searchCoverageTargets("store")).map((target) => target.name)).toEqual([
        "Mara Example",
        "Store 1",
        "Store 2",
      ]);

      // Not to a peer, not to someone above, not to themself.
      for (const who of ["max", "ada", "lee"] as const) {
        const refused = await add(who, "person", "rita");
        expect(refused, who).toMatchObject({ ok: false, code: "notPermitted" });
        expect(refused.ok ? "" : refused.message, who).toMatch(/\S/);
      }
    });

    it("hides from a lead what is outside their part, and does not let them take it back", async () => {
      await serve("lee", "rita");
      await serve("bea", "rita", "theo");
      as("lee");
      const entries = await entriesOf("bea");
      expect(entries.map((entry) => entry.target?.name ?? null).sort()).toEqual(["Rita Example", null]);
      const outside = entries.find((entry) => entry.target === null)!;
      expect(outside.gone).toBe(false);
      expect(await removeMemberCoverageAction(outside.id)).toEqual({ ok: false, code: "targetNotFound" });
      const result = await getMemberCoverage(memberIds.bea);
      expect(result.ok && "person" in result).toBe(false);
      as("ada");
      expect(await getMemberCoverage(memberIds.bea)).toMatchObject({
        person: { name: "Bea Example", active: true },
        jobAccess: "unit",
        lockedReason: null,
      });
    });

    it("says when someone served left the chart, and lets even a limited lead clear it", async () => {
      await serve("lee", "theo");
      await serve("bea", "rita");
      await load(company({ rita: false }));
      expect(await visible("bea")).toEqual(["hrOffice"]);
      as("ada");
      const everyone = (Object.keys(MEMBERS) as MemberKey[]).map((who) => listed(who));
      await serve("remy");
      await serve("bruno");
      expect(await listMemberChartNotes(limitedRoles(), everyone)).toEqual({
        ...noted("bea", { area: { served: 1, gone: 1, nowhere: false } }),
        ...noted("lee", { area: { served: 1, gone: 0, nowhere: false } }),
      });
      await serve("lee");
      expect(await listMemberChartNotes(limitedRoles(), everyone)).toMatchObject(
        noted("lee", { area: { served: 0, gone: 0, nowhere: true } }),
      );
      // Nobody signs in with a closed account, so its area is nothing to act on.
      expect(
        await listMemberChartNotes(limitedRoles(), [listed("bea", "suspended"), listed("lee", "inactive")]),
      ).toEqual(noted("bea", { area: { served: 1, gone: 0, nowhere: false } }));

      await serve("lee", "theo");
      as("lee");
      const [entry] = await entriesOf("bea");
      expect(entry).toMatchObject({ target: null, gone: true });
      expect(await removeMemberCoverageAction(entry!.id)).toEqual({ ok: true });
      await load(company());
    });

    it("tells who reads the whole chart about members who left it or changed job title", async () => {
      for (const who of ["bea", "bruno", "remy", "mara", "lee"] as const) await serve(who, "1.dc");
      const chart = company();
      await load({
        ...chart,
        people: chart.people
          .filter((person) => person.id !== "bruno")
          .map((person) => (person.id === "bea" ? { ...person, jobTitle: "HR LEAD II" } : person)),
      });
      const byTitle = limitedRoles({ partner: ["HR Partner"], lead: ["HR Lead*"] });
      const area = { served: 1, gone: 0, nowhere: false };
      const everyone = (Object.keys(MEMBERS) as MemberKey[]).map((who) => listed(who));
      as("ada");
      expect(await listMemberChartNotes(byTitle, everyone)).toEqual({
        // Now has the job title of the lead.
        ...noted("bea", { area, suggestedRole: roles.lead }),
        ...noted("bruno", { area, left: true }),
        // Their job titles suggest no role, so nothing is said of the one they have.
        ...noted("remy", { area }),
        ...noted("mara", { area }),
        ...noted("lee", { area }),
      });
      // An account that is closed already is nothing to act on.
      expect(
        await listMemberChartNotes(byTitle, [listed("bruno", "suspended"), listed("bea", "suspended")]),
      ).toEqual({ ...noted("bruno", { area }), ...noted("bea", { area }) });
      // A role nobody is given by job title says nothing about the job title of whoever has it.
      expect(await listMemberChartNotes(limitedRoles({ lead: ["HR Lead*"] }), [listed("bea")])).toEqual(
        noted("bea", { area }),
      );
      // Someone limited to a part of the chart is not told which account a person signs in with.
      as("lee");
      expect(await listMemberChartNotes(byTitle, everyone)).toEqual(
        Object.assign({}, ...(["bea", "bruno", "remy", "mara", "lee"] as const).map((who) => noted(who, { area }))),
      );
      await load(company());
    });

    it("answers nothing about a member of another workspace", async () => {
      as("ada");
      expect(await getMemberCoverageAction("member-of-nobody")).toEqual({ ok: false, code: "memberNotFound" });
      expect(
        await addMemberCoverageAction({ memberId: "member-of-nobody", kind: "person", targetId: people.rita! }),
      ).toEqual({ ok: false, code: "memberNotFound" });
      expect(
        await addMemberCoverageAction({ memberId: memberIds.bea, kind: "person", targetId: "not-an-id" }),
      ).toEqual({ ok: false, code: "targetNotFound" });
    });
  });

  it("changes nothing for a role that reaches the whole chart", async () => {
    await serve("max");
    const everyoneElse = await actsOn("max", ALL);
    await serve("max", "rita");
    expect(await actsOn("max", ALL)).toEqual(everyoneElse);
  });
});
