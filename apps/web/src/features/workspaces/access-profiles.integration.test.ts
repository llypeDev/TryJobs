import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, desc, eq, inArray } from "drizzle-orm";

import { jobCreateSchema } from "@tryjobs/validators";
import {
  auditLogs,
  customRoles,
  db,
  jobRequisitions,
  jobs,
  member,
  orgCoverage,
  orgImports,
  orgPeople,
  orgUnits,
  user,
} from "@tryjobs/db";

import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

const ctx = vi.hoisted(() => ({ workspaceId: "", userId: "", memberId: "", roleKey: "owner" }));

vi.mock("@/features/workspaces/context", () => ({
  getWorkspaceContext: vi.fn(async () => ({
    organization: { id: ctx.workspaceId, name: "Acme", slug: "acme" },
    user: { id: ctx.userId, email: "actor@example.test", name: "Actor", image: null },
    membership: { id: ctx.memberId, role: ctx.roleKey },
    role: ctx.roleKey,
    roleKey: ctx.roleKey,
    session: {},
  })),
  getWorkspaceContextOrNull: vi.fn(async () => null),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("next-intl/server", async () => (await import("@/test-support/intl-server-mock")).intlServerMock);
vi.mock("@/server/webhooks/emit", () => ({ emitWebhookEvent: vi.fn(async () => undefined) }));

import { createJob } from "@/features/jobs/data";
import { createJobForApi } from "@/features/jobs/service";
import { searchOrgUnitsAction, setJobOrgUnitAction } from "@/features/org-chart/actions";
import { listJobTitlesForRoles } from "@/features/org-chart/levels";
import { homeUnitId } from "@/features/org-chart/placement";
import { planOrgSnapshot } from "@/features/org-chart/snapshot";
import { importOrgSnapshot } from "@/features/org-chart/sync";
import {
  createJobFromRequisitionAction,
  createRequisitionAction,
  updateRequisitionAction,
} from "@/features/requisitions/actions";
import {
  createRequisition,
  decideRequisition,
  getRequisition,
  listRequisitions,
  requisitionUnitField,
  sessionRequisitionActor,
  submitRequisition,
} from "@/features/requisitions/service";
import { requisitionCreateSchema } from "@/features/requisitions/shared";
import { jobScopeSql } from "@/features/search/scope";
import { newJobBase } from "@/lib/mcp/tools/jobs/helpers";

import { updateMemberRolesAction } from "./actions";
import { getRolePolicy } from "./member-permissions";
import { ROLE_TEMPLATES, ROLE_TEMPLATE_IDS, roleTemplateScope } from "./role-templates";
import { listWorkspaceRoles } from "./permissions-server";
import { createCustomRole, deleteCustomRole, updateCustomRole } from "./roles-actions";

/**
 * Two regions of stores, a warehouse and a head office:
 *
 *   Acme
 *   ├─ Head office ─ Operations: Rita and Theo (regionals)   HR: Bea and Bruno (partners), Lia (their lead)
 *   ├─ Store 1 ← Mara, with Sam          ┐ under Rita
 *   ├─ Store 2 ← Milo                    ┘
 *   ├─ Store 3 and Store 4 ← Nora          under Theo
 *   └─ Warehouse ← Carl, with Cleo
 *
 * Every member's role is one of the role templates, created the way the
 * product creates it, so this is what each profile really gets.
 */
const CHART = {
  source: "Synthetic",
  units: [
    { id: "1", name: "Acme" },
    { id: "1.hq", parentId: "1", name: "Head office", kind: "branch" },
    { id: "1.hq.ops", parentId: "1.hq", name: "Operations" },
    { id: "1.hq.hr", parentId: "1.hq", name: "HR" },
    { id: "1.s1", parentId: "1", name: "Store 1", kind: "branch" },
    { id: "1.s1.sales", parentId: "1.s1", name: "Sales" },
    { id: "1.s2", parentId: "1", name: "Store 2", kind: "branch" },
    { id: "1.s3", parentId: "1", name: "Store 3", kind: "branch" },
    { id: "1.s4", parentId: "1", name: "Store 4", kind: "branch" },
    { id: "1.dc", parentId: "1", name: "Warehouse", kind: "branch" },
    { id: "1.dc.floor", parentId: "1.dc", name: "Floor" },
  ],
  people: [
    { id: "rita", name: "Rita Example", unitId: "1.hq.ops" },
    { id: "theo", name: "Theo Example", unitId: "1.hq.ops" },
    { id: "lia", name: "Lia Example", unitId: "1.hq.hr" },
    { id: "bea", name: "Bea Example", unitId: "1.hq.hr", managerId: "lia" },
    { id: "bruno", name: "Bruno Example", unitId: "1.hq.hr", managerId: "lia" },
    { id: "mara", name: "Mara Example", unitId: "1.s1", managerId: "rita" },
    { id: "sam", name: "Sam Example", unitId: "1.s1.sales", managerId: "mara" },
    { id: "milo", name: "Milo Example", unitId: "1.s2", managerId: "rita" },
    { id: "nora", name: "Nora Example", unitId: "1.s3", managerId: "theo" },
    { id: "neto", name: "Neto Example", unitId: "1.s4", managerId: "nora" },
    { id: "carl", name: "Carl Example", unitId: "1.dc" },
    { id: "cleo", name: "Cleo Example", unitId: "1.dc.floor", managerId: "carl" },
  ],
};

const MEMBERS = {
  mara: "store_manager",
  nora: "store_manager",
  carl: "site_manager",
  bea: "hr_partner",
  bruno: "hr_partner",
  lia: "hr_partner_lead",
  remy: "site_recruiter", // looks after the warehouse and is on no chart
  max: "recruiter",
  ada: "admin",
} as const;
type Who = keyof typeof MEMBERS;

describe.skipIf(!runPipelineIntegration)("access by profile (database)", () => {
  let fx: PipelineFixture;
  const tag = randomUUID().slice(0, 8);
  const roleKeys: Record<string, string> = { recruiter: "recruiter", admin: "admin" };
  const units: Record<string, string> = {};
  const people: Record<string, string> = {};
  const userOf = (who: Who) => `${who}-${tag}`;
  const memberOf = (who: Who) => `member-${who}-${tag}`;

  const as = (who: Who) => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = userOf(who);
    ctx.memberId = memberOf(who);
    ctx.roleKey = roleKeys[MEMBERS[who]]!;
  };
  const actor = async (who: Who) => {
    as(who);
    return sessionRequisitionActor();
  };
  const home = async (who: Who) => {
    const { scope } = await getRolePolicy(fx.workspaceId, roleKeys[MEMBERS[who]]!);
    const id = await homeUnitId({ workspaceId: fx.workspaceId, userId: userOf(who), scope });
    return Object.keys(units).find((key) => units[key] === id) ?? null;
  };
  const unitOfJob = async (jobId: string) => {
    const [job] = await db.select({ unit: jobs.orgUnitId }).from(jobs).where(eq(jobs.id, jobId));
    return Object.keys(units).find((key) => units[key] === job!.unit) ?? null;
  };
  /** Whether the job is one of those this profile finds in the product. */
  const seesJob = async (who: Who, jobId: string) => {
    const policy = await getRolePolicy(fx.workspaceId, roleKeys[MEMBERS[who]]!);
    const rows = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        and(
          eq(jobs.id, jobId),
          jobScopeSql({ workspaceId: fx.workspaceId, userId: userOf(who), ...policy }),
        ),
      );
    return rows.length === 1;
  };
  const whoSees = async (jobId: string) => {
    const seen: Who[] = [];
    for (const who of Object.keys(MEMBERS) as Who[]) if (await seesJob(who, jobId)) seen.push(who);
    return seen;
  };
  const whoReadsRequisition = async (id: string) => {
    const readers: Who[] = [];
    for (const who of Object.keys(MEMBERS) as Who[]) {
      const session = await actor(who);
      const [one, list] = [await getRequisition(session, id), await listRequisitions(session)];
      const listed = list.ok && list.items.some((item) => item.id === id);
      // The page, the list and the counts are cut by the same rule.
      expect(listed, who).toBe(one.ok);
      if (one.ok) readers.push(who);
    }
    return readers;
  };
  const request = (title: string, more: Record<string, unknown> = {}) =>
    createRequisitionAction({ title, openings: 1, ...more });

  beforeAll(async () => {
    fx = await createPipelineFixture();
    await db.insert(member).values({
      id: `member-owner-${tag}`,
      organizationId: fx.workspaceId,
      userId: fx.userId,
      role: "owner",
      createdAt: new Date(),
    });
    for (const [who, kind] of Object.entries(MEMBERS) as [Who, string][]) {
      await db.insert(user).values({
        id: userOf(who),
        name: who,
        email: `${userOf(who)}@example.test`,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await db.insert(member).values({
        id: memberOf(who),
        organizationId: fx.workspaceId,
        userId: userOf(who),
        role: kind === "admin" ? "admin" : "recruiter",
        createdAt: new Date(),
      });
    }
    // An administrator creates the five roles from their templates and hands them out.
    as("ada");
    for (const id of ROLE_TEMPLATE_IDS) {
      const created = await createCustomRole({
        name: `${id} ${tag}`,
        permissions: [...ROLE_TEMPLATES[id]],
        scope: roleTemplateScope(),
      });
      expect(created, id).toEqual({ ok: true });
      const [row] = await db
        .select({ key: customRoles.key })
        .from(customRoles)
        .where(and(eq(customRoles.workspaceId, fx.workspaceId), eq(customRoles.name, `${id} ${tag}`)));
      roleKeys[id] = row!.key;
    }
    expect(
      await updateMemberRolesAction({
        changes: (Object.keys(MEMBERS) as Who[])
          .filter((who) => MEMBERS[who] !== "admin")
          .map((who) => ({ memberId: memberOf(who), role: roleKeys[MEMBERS[who]]! })),
      }),
    ).toEqual({ success: true });

    const planned = planOrgSnapshot(CHART);
    if (!planned.ok) throw new Error(planned.error.code);
    await importOrgSnapshot({ workspaceId: fx.workspaceId, actorId: null, plan: planned.plan });
    for (const row of await db.select().from(orgUnits).where(eq(orgUnits.workspaceId, fx.workspaceId))) {
      units[row.externalId] = row.id;
    }
    for (const row of await db.select().from(orgPeople).where(eq(orgPeople.workspaceId, fx.workspaceId))) {
      people[row.externalId] = row.id;
    }
    for (const who of ["mara", "nora", "carl", "bea", "bruno", "lia"] as const) {
      await db.update(orgPeople).set({ memberId: memberOf(who) }).where(eq(orgPeople.id, people[who]!));
    }
    // Bea looks after Rita's region, Bruno after Theo's, Lia after both, Remy after the warehouse.
    await db.insert(orgCoverage).values([
      { workspaceId: fx.workspaceId, memberId: memberOf("bea"), personId: people.rita! },
      { workspaceId: fx.workspaceId, memberId: memberOf("bruno"), personId: people.theo! },
      { workspaceId: fx.workspaceId, memberId: memberOf("lia"), personId: people.rita! },
      { workspaceId: fx.workspaceId, memberId: memberOf("lia"), personId: people.theo! },
      { workspaceId: fx.workspaceId, memberId: memberOf("remy"), unitId: units["1.dc"]! },
    ]);
  });

  afterAll(async () => {
    if (!fx) return;
    await db.delete(jobs).where(eq(jobs.workspaceId, fx.workspaceId));
    await db.delete(jobRequisitions).where(eq(jobRequisitions.workspaceId, fx.workspaceId));
    await db.delete(orgImports).where(eq(orgImports.workspaceId, fx.workspaceId));
    await db.delete(orgPeople).where(eq(orgPeople.workspaceId, fx.workspaceId));
    await db.delete(orgUnits).where(eq(orgUnits.workspaceId, fx.workspaceId));
    await fx.cleanup();
    await db.delete(user).where(inArray(user.id, (Object.keys(MEMBERS) as Who[]).map(userOf)));
  });
  beforeEach(() => as("ada"));

  describe("where things land", () => {
    it("knows the one place each profile works in, and does not guess among several", async () => {
      expect(await home("mara")).toBe("1.s1");
      expect(await home("nora")).toBeNull(); // two stores
      expect(await home("carl")).toBe("1.dc");
      expect(await home("remy")).toBe("1.dc");
      expect(await home("bea")).toBeNull(); // the two stores of Rita's region
      // A role that reaches every job opens them for anywhere.
      expect(await home("max")).toBeNull();
      expect(await home("ada")).toBeNull();
    });

    it("puts a job nobody placed in its creator's unit, and leaves an explicit choice alone", async () => {
      as("mara");
      const own = await createJob(newJobBase("Cashier"));
      expect(await unitOfJob(own.id)).toBe("1.s1");
      expect(await whoSees(own.id)).toEqual(["mara", "bea", "lia", "max", "ada"]);
      as("max");
      const anywhere = await createJob(newJobBase("Buyer"));
      expect(await unitOfJob(anywhere.id)).toBeNull();
      as("mara");
      const nowhere = await createJob(newJobBase("Stocker"), { placement: { orgUnitId: null } });
      expect(await unitOfJob(nowhere.id)).toBeNull();
    });

    it("does the same with a job from TryJobs AI or the API, which never ask", async () => {
      const opened = async (who: Who) => {
        const job = await createJobForApi({
          workspaceId: fx.workspaceId,
          actorUserId: userOf(who),
          values: jobCreateSchema.parse({ title: "Cashier" }),
        });
        return unitOfJob(job.id);
      };
      expect(await opened("mara")).toBe("1.s1");
      expect(await opened("nora")).toBeNull(); // two stores
      expect(await opened("max")).toBeNull();
    });

    it("finds only the units of one's own part of the chart", async () => {
      const found = async (who: Who, query: string) => {
        as(who);
        return (await searchOrgUnitsAction(query)).map((unit) => unit.externalId).sort();
      };
      expect(await found("ada", "store")).toEqual(["1.s1", "1.s2", "1.s3", "1.s4"]);
      expect(await found("max", "store")).toEqual(["1.s1", "1.s2", "1.s3", "1.s4"]);
      expect(await found("mara", "store")).toEqual(["1.s1"]);
      expect(await found("nora", "store")).toEqual(["1.s3", "1.s4"]);
      expect(await found("remy", "store")).toEqual([]);
      expect(await found("remy", "warehouse")).toEqual(["1.dc"]);
      // An HR partner places nothing, so has nothing to search for.
      as("bea");
      await expect(searchOrgUnitsAction("store")).rejects.toThrow();
    });

    it("keeps a store's job in the store, whoever limited to it edits the job", async () => {
      as("mara");
      const { id: jobId } = await createJob(newJobBase("Seller"));
      const move = (unit: string | null) =>
        setJobOrgUnitAction({ jobId, unitId: unit === null ? null : units[unit]! });
      expect(await move("1.s1.sales")).toEqual({ ok: true });
      expect(await move("1.s2")).toEqual({ ok: false, code: "unitNotFound" });
      expect(await move(null)).toEqual({ ok: false, code: "notPermitted" });
      expect(await unitOfJob(jobId)).toBe("1.s1.sales");
      as("nora");
      expect(await move("1.s3")).toEqual({ ok: false, code: "notPermitted" });
      as("max");
      expect(await move("1.s2")).toEqual({ ok: true });
      expect(await move(null)).toEqual({ ok: true });
    });
  });

  describe("requisitions", () => {
    it("asks where the opening is only of those who work in one part of the chart", async () => {
      const field = async (who: Who) => {
        const answer = await requisitionUnitField(await actor(who));
        return answer && { required: answer.required, homes: answer.homes.map((unit) => unit.externalId) };
      };
      expect(await field("mara")).toEqual({ required: true, homes: ["1.s1"] });
      expect(await field("nora")).toEqual({ required: true, homes: ["1.s3", "1.s4"] });
      expect(await field("max")).toEqual({ required: false, homes: [] });
    });

    it("are read by who looks after the store, and by nobody in the other region", async () => {
      as("mara");
      const asked = await request("Cashier for Store 1");
      expect(asked.success).toBe(true);
      expect(await whoReadsRequisition(asked.id!)).toEqual(["mara", "bea", "lia", "max", "ada"]);
      const list = await listRequisitions(await actor("bea"));
      expect(list.ok && list.items.find((item) => item.id === asked.id)?.place).toBe("Store 1");
      const detail = await getRequisition(await actor("bea"), asked.id!);
      expect(detail.ok && detail.detail.unit).toMatchObject({ externalId: "1.s1", trail: ["Acme"] });
    });

    it("never show a store manager the request to replace them", async () => {
      as("ada");
      const replacement = await request("Store manager for Store 1", { orgUnitId: units["1.s1"] });
      expect(await whoReadsRequisition(replacement.id!)).toEqual(["bea", "lia", "max", "ada"]);
    });

    it("refuse a unit outside one's part of the chart, on creating and on changing", async () => {
      as("mara");
      expect(await request("Wrong store", { orgUnitId: units["1.s2"] })).toMatchObject({
        success: false,
        code: "orgUnitNotFound",
      });
      expect(await request("Not a unit", { orgUnitId: "somewhere" })).toMatchObject({
        success: false,
        code: "orgUnitNotFound",
      });
      const asked = await request("Right store", { orgUnitId: units["1.s1.sales"] });
      const change = (orgUnitId: string | null) =>
        updateRequisitionAction(asked.id!, { openings: 2, orgUnitId });
      expect(await change(units["1.s3"]!)).toMatchObject({ success: false, code: "orgUnitNotFound" });
      expect(await change(units["1.s1.sales"]!)).toMatchObject({ success: true });
      const [row] = await db.select().from(jobRequisitions).where(eq(jobRequisitions.id, asked.id!));
      expect(row).toMatchObject({ openings: 2, orgUnitId: units["1.s1.sales"] });
    });

    it("keep a unit that left the chart when something else is changed", async () => {
      as("mara");
      const asked = await request("Seller", { orgUnitId: units["1.s1.sales"] });
      await db.update(orgUnits).set({ active: false }).where(eq(orgUnits.id, units["1.s1.sales"]!));
      expect(
        await updateRequisitionAction(asked.id!, { openings: 3, orgUnitId: units["1.s1.sales"] }),
      ).toMatchObject({ success: true });
      expect(await request("Another", { orgUnitId: units["1.s1.sales"] })).toMatchObject({
        code: "orgUnitNotFound",
      });
      await db.update(orgUnits).set({ active: true }).where(eq(orgUnits.id, units["1.s1.sales"]!));
    });

    it("take a request from the API to the requester's own unit", async () => {
      const input = requisitionCreateSchema.parse({ title: "From the API" });
      const mine = await createRequisition(await actor("mara"), input);
      expect(mine.ok && mine.requisition.orgUnitId).toBe(units["1.s1"]);
      const recruiters = await createRequisition(await actor("max"), input);
      expect(recruiters.ok && recruiters.requisition.orgUnitId).toBeNull();
    });

    it("carry the store to the job, so the same people follow it", async () => {
      as("nora");
      const asked = await request("Cashier for Store 4", { orgUnitId: units["1.s4"] });
      expect((await submitRequisition(await actor("nora"), asked.id!, userOf("ada"))).ok).toBe(true);
      expect((await decideRequisition(await actor("ada"), asked.id!, "approved")).ok).toBe(true);
      as("max");
      const opened = await createJobFromRequisitionAction(asked.id!);
      expect(opened.success).toBe(true);
      expect(await unitOfJob(opened.jobId!)).toBe("1.s4");
      expect(await whoSees(opened.jobId!)).toEqual(["nora", "bruno", "lia", "max", "ada"]);
    });
  });

  describe("confidential jobs", () => {
    it("open to the partner of the region, not to the other partner nor the site recruiter", async () => {
      const { jobId } = await fx.addJob();
      const { jobId: warehouseJobId } = await fx.addJob();
      await db
        .update(jobs)
        .set({ confidential: true, orgUnitId: units["1.s1"]!, replacesPersonId: people.mara! })
        .where(eq(jobs.id, jobId));
      await db
        .update(jobs)
        .set({ confidential: true, orgUnitId: units["1.dc.floor"]! })
        .where(eq(jobs.id, warehouseJobId));
      expect(await whoSees(jobId)).toEqual(["bea", "lia", "ada"]);
      expect(await whoSees(warehouseJobId)).toEqual(["ada"]);
    });
  });

  describe("roles", () => {
    it("record who changed each member's role, and only the ones that changed", async () => {
      const changesOf = async (who: Who) =>
        (
          await db
            .select({ actorId: auditLogs.actorId, metadata: auditLogs.metadata })
            .from(auditLogs)
            .where(
              and(
                eq(auditLogs.workspaceId, fx.workspaceId),
                eq(auditLogs.action, "member.role_changed"),
                eq(auditLogs.resourceId, memberOf(who)),
              ),
            )
        ).map((row) => ({ ...row }));
      // Set in `beforeAll`: Mara was a recruiter before, Max stayed one.
      expect(await changesOf("mara")).toEqual([
        { actorId: userOf("ada"), metadata: { newRole: roleKeys.store_manager } },
      ]);
      expect(await changesOf("max")).toEqual([]);
    });

    it("keep the job titles they are for until someone sends a new list", async () => {
      as("ada");
      const role = { name: `Titled ${tag}`, permissions: ["jobs:view"], scope: roleTemplateScope() };
      const key = `titled-${tag}`;
      const saved = async () =>
        (await listWorkspaceRoles()).find((summary) => summary.key === key)?.jobTitles;
      expect(await createCustomRole({ ...role, jobTitles: ["Store Manager", " store  manager "] })).toEqual({ ok: true });
      expect(await saved()).toEqual(["Store Manager"]);
      // From a screen that does not show them, as without an org chart.
      expect(await updateCustomRole({ key, ...role })).toEqual({ ok: true });
      expect(await saved()).toEqual(["Store Manager"]);
      expect(await updateCustomRole({ key, ...role, jobTitles: [] })).toEqual({ ok: true });
      expect(await saved()).toEqual([]);
      const [created] = await db
        .select({ metadata: auditLogs.metadata })
        .from(auditLogs)
        .where(and(eq(auditLogs.workspaceId, fx.workspaceId), eq(auditLogs.action, "role.created")))
        .orderBy(desc(auditLogs.createdAt))
        .limit(1);
      expect(created!.metadata).toMatchObject({ key, jobTitles: "Store Manager" });
      expect(await deleteCustomRole({ key })).toEqual({ ok: true });
    });

    it("list the job titles in use only for whoever edits roles and reads the whole chart", async () => {
      await db.update(orgPeople).set({ jobTitle: "Store Manager" }).where(eq(orgPeople.id, people.mara!));
      as("ada");
      expect(await listJobTitlesForRoles()).toEqual([
        expect.objectContaining({ title: "Store Manager", people: 1 }),
      ]);
      as("max");
      expect(await listJobTitlesForRoles()).toBeNull();
      as("lia");
      expect(await listJobTitlesForRoles()).toBeNull();
    });

    it("refuse to be deleted while somebody holds them, and move nobody", async () => {
      as("ada");
      const refused = await deleteCustomRole({ key: roleKeys.hr_partner! });
      expect(refused.ok).toBe(false);
      expect(refused.error).toMatch(/^2 members have this role/);
      const holders = await db
        .select({ role: member.role })
        .from(member)
        .where(inArray(member.id, [memberOf("bea"), memberOf("bruno")]));
      expect(holders).toEqual([{ role: roleKeys.hr_partner }, { role: roleKeys.hr_partner }]);

      expect(
        await createCustomRole({ name: `Spare ${tag}`, permissions: ["jobs:view"], scope: roleTemplateScope() }),
      ).toEqual({ ok: true });
      expect(await deleteCustomRole({ key: `spare-${tag}` })).toEqual({ ok: true });
    });
  });
});
