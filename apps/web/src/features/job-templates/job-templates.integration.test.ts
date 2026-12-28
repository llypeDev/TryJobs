import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, asc, eq } from "drizzle-orm";

import {
  customFieldDefinitions,
  customRoles,
  db,
  externalReferences,
  jobRequisitions,
  jobStages,
  jobTemplates,
  jobs,
} from "@tryjobs/db";

import type { Permission } from "@/features/workspaces/permissions";
import { addMember, removeUsers } from "@/test-support/member-fixture";
import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

/**
 * The template library against a real Postgres: who reads and who changes it,
 * what a template keeps of a job, and what a job opened from one receives.
 */
const ctx = vi.hoisted(() => ({ workspaceId: "", userId: "", roleKey: "owner" }));
const audit = vi.hoisted(() => ({ logAuditEvent: vi.fn(async (event: unknown) => void event) }));

vi.mock("@/features/workspaces/context", () => ({
  getWorkspaceContext: vi.fn(async () => ({
    organization: { id: ctx.workspaceId, name: "Acme", slug: "acme" },
    user: { id: ctx.userId, email: "person@example.test", name: "Person", image: null },
    membership: { id: "membership", role: ctx.roleKey },
    role: ctx.roleKey,
    roleKey: ctx.roleKey,
    session: {},
  })),
  getWorkspaceContextOrNull: vi.fn(async () => null),
}));
vi.mock("@/lib/audit-log", () => audit);
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}));

import { createJobAction } from "@/features/jobs/actions";
import { createJobFromRequisitionAction } from "@/features/requisitions/actions";

import {
  deleteJobTemplateAction,
  duplicateJobTemplateAction,
  listJobTemplateOptionsAction,
  saveJobAsTemplateAction,
  saveJobTemplateAction,
} from "./actions";
import { countJobTemplates, getJobTemplate, listJobTemplates } from "./data";
import type { JobTemplateStage } from "./shared";

const STAGES: JobTemplateStage[] = [
  { name: "Resume review", kind: "applied", color: "#112233" },
  { name: "Store visit", kind: "interview", color: "#445566" },
  { name: "Signed", kind: "hired", color: "#778899" },
  { name: "Not this time", kind: "rejected", color: "#AABBCC" },
];

function form(entries: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

describe.skipIf(!runPipelineIntegration)("job templates (database)", () => {
  const tag = randomUUID().slice(0, 8);
  const roles = {
    /** Opens jobs, does not change the library. */
    opener: `opener-${tag}`,
    /** Neither. */
    reader: `reader-${tag}`,
    /** Both, inside Sales. */
    sales: `sales-${tag}`,
  };
  let fx: PipelineFixture;
  let person = "";

  function as(roleKey: string) {
    ctx.roleKey = roleKey;
    ctx.userId = roleKey === "owner" ? fx.userId : person;
  }

  /** Saves through the editor's action, as the owner unless told otherwise. */
  async function save(entries: Record<string, string>): Promise<string> {
    const result = await saveJobTemplateAction(form(entries));
    if (!result.success) throw new Error(result.error);
    return result.templateId;
  }

  const stored = async (id: string) =>
    (await db.select().from(jobTemplates).where(eq(jobTemplates.id, id)))[0]!;
  const jobById = async (id: string) => (await db.select().from(jobs).where(eq(jobs.id, id)))[0]!;
  const stagesOf = async (jobId: string) =>
    db
      .select({ name: jobStages.name, kind: jobStages.kind, color: jobStages.color })
      .from(jobStages)
      .where(eq(jobStages.jobId, jobId))
      .orderBy(asc(jobStages.order));

  beforeAll(async () => {
    fx = await createPipelineFixture();
    ctx.workspaceId = fx.workspaceId;
    const role = (key: string, permissions: Permission[], departments: string[] = []) => ({
      workspaceId: fx.workspaceId,
      key,
      name: key,
      permissions,
      scope: { jobAccess: "all" as const, departments, regions: [] },
    });
    await db.insert(customRoles).values([
      role(roles.opener, ["jobs:view", "jobs:create"]),
      role(roles.reader, ["jobs:view"]),
      role(roles.sales, ["jobs:view", "jobs:create", "templates:manage"], ["Sales"]),
    ]);
    await db.insert(customFieldDefinitions).values({
      workspaceId: fx.workspaceId,
      entity: "job",
      key: "cost_center",
      label: "Cost center",
      type: "text",
      required: true,
    });
    person = await addMember(fx.workspaceId, roles.opener);
  });
  afterAll(async () => {
    await db.delete(jobRequisitions).where(eq(jobRequisitions.workspaceId, fx.workspaceId));
    await fx?.cleanup();
    await removeUsers([person]);
  });
  beforeEach(async () => {
    as("owner");
    audit.logAuditEvent.mockClear();
    await db.delete(jobTemplates).where(eq(jobTemplates.workspaceId, fx.workspaceId));
  });

  describe("the library", () => {
    it("keeps the role and leaves the opening out", async () => {
      const id = await save({
        templateName: "  Cashier   (new store) ",
        templateRoleCode: " 1234 ",
        title: "Cashier",
        slug: "cashier",
        department: "Stores",
        location: "Springfield",
        employmentType: "part_time",
        workplaceType: "onsite",
        description: "<p>Serve our customers.</p>",
        openings: "7",
        validThrough: "2099-12-01",
        salaryMin: "10",
        salaryMax: "20",
        currency: "EUR",
        salaryPeriod: "hourly",
        keywordsJson: JSON.stringify(["till", "service"]),
        contentSectionsJson: JSON.stringify([{ title: "Requirements", body: "<p>Patience.</p>" }]),
        applicationQuestionsJson: JSON.stringify([{ label: "Why us?", type: "text", required: true }]),
        customFieldsJson: JSON.stringify({ cost_center: null }),
        templateStagesJson: JSON.stringify(STAGES),
      });

      const template = await stored(id);
      expect(template).toMatchObject({
        name: "Cashier (new store)",
        title: "Cashier",
        roleCode: "1234",
        department: "Stores",
        stages: STAGES,
        createdById: fx.userId,
        updatedById: fx.userId,
        content: {
          location: "Springfield",
          employmentType: "part_time",
          workplaceType: "onsite",
          description: "<p>Serve our customers.</p>",
          salaryMin: 10,
          salaryMax: 20,
          currency: "EUR",
          salaryPeriod: "hourly",
          keywords: ["till", "service"],
          contentSections: [{ title: "Requirements", body: "<p>Patience.</p>" }],
          applicationConfig: { questions: [{ label: "Why us?" }] },
        },
      });
      for (const key of ["slug", "openings", "validThrough", "title", "department"]) {
        expect(template.content).not.toHaveProperty(key);
      }
      expect(audit.logAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: "job_template.created", resourceId: id }),
      );
      expect(await listJobTemplates()).toEqual([
        expect.objectContaining({
          id,
          location: "Springfield",
          employmentType: "part_time",
          questions: 1,
          stages: 4,
          manageable: true,
        }),
      ]);
    });

    it("refuses a name in use, whatever its case, and invalid stages", async () => {
      const id = await save({ title: "Cashier" });
      expect((await stored(id)).name).toBe("Cashier");
      expect((await stored(id)).stages).toBeNull();
      const other = await save({ title: "Cashier", templateName: "Cashier 2" });

      expect(await saveJobTemplateAction(form({ title: "CASHIER" }))).toMatchObject({
        success: false,
        code: "nameTaken",
      });
      expect(
        await saveJobTemplateAction(form({ templateId: other, title: "Cashier", templateName: "cashier" })),
      ).toMatchObject({ success: false, code: "nameTaken" });
      expect(
        await saveJobTemplateAction(
          form({ title: "Driver", templateStagesJson: JSON.stringify([{ name: "Signed", kind: "hired" }]) }),
        ),
      ).toMatchObject({ success: false, code: "stagesInvalid" });
      expect(await saveJobTemplateAction(form({ title: " " }))).toMatchObject({
        success: false,
        code: "invalidTemplate",
      });
    });

    it("updates, duplicates and deletes", async () => {
      const id = await save({
        title: "Driver",
        description: "<p>Drive.</p>",
        templateStagesJson: JSON.stringify(STAGES),
      });
      await save({ templateId: id, title: "Truck driver", templateName: "Driver", description: "<p>Drive.</p>" });
      expect(await stored(id)).toMatchObject({ name: "Driver", title: "Truck driver", stages: null });

      await save({
        templateId: id,
        title: "Truck driver",
        templateName: "Driver",
        description: "<p>Drive.</p>",
        templateStagesJson: JSON.stringify(STAGES),
      });
      const first = await duplicateJobTemplateAction(id);
      const second = await duplicateJobTemplateAction(id);
      if (!first.success || !second.success) throw new Error("not duplicated");
      const [copy, another] = [await stored(first.templateId), await stored(second.templateId)];
      expect(copy).toMatchObject({ title: "Truck driver", stages: STAGES });
      expect(copy.content).toEqual((await stored(id)).content);
      expect(new Set(["Driver", copy.name, another.name]).size).toBe(3);

      await db.insert(externalReferences).values({
        workspaceId: fx.workspaceId,
        source: "elsewhere",
        entity: "job_template",
        externalId: "42",
        entityId: id,
      });
      expect(await deleteJobTemplateAction(id)).toEqual({ success: true });
      expect(await stored(id)).toBeUndefined();
      // What tied it to another system goes too, so importing brings it back.
      expect(
        await db.select().from(externalReferences).where(eq(externalReferences.entityId, id)),
      ).toEqual([]);
      expect(await deleteJobTemplateAction(id)).toMatchObject({ success: false, code: "templateNotFound" });
      expect(await getJobTemplate("not-an-id")).toBeNull();
    });

    it("is read by whoever opens jobs and changed by whoever manages templates", async () => {
      const id = await save({ title: "Cashier" });

      as(roles.opener);
      expect((await listJobTemplateOptionsAction()).map((option) => option.id)).toEqual([id]);
      expect(await getJobTemplate(id)).toMatchObject({ id });
      for (const refused of [
        await saveJobTemplateAction(form({ title: "Driver" })),
        await saveJobTemplateAction(form({ templateId: id, title: "Driver" })),
        await duplicateJobTemplateAction(id),
        await deleteJobTemplateAction(id),
        await saveJobAsTemplateAction({ jobId: fx.jobId, name: "From a job" }),
      ]) {
        expect(refused).toMatchObject({ success: false, code: "notPermitted" });
      }

      as(roles.reader);
      expect(await listJobTemplateOptionsAction()).toEqual([]);
      expect(await countJobTemplates()).toBeUndefined();
      await expect(listJobTemplates()).rejects.toThrow();
      await expect(getJobTemplate(id)).rejects.toThrow();
      expect((await stored(id)).title).toBe("Cashier");
    });

    it("limits a role to its departments, and shared templates to reading", async () => {
      const shared = await save({ title: "Anyone" });
      const sales = await save({ title: "Seller", department: "Sales" });
      const legal = await save({ title: "Lawyer", department: "Legal" });

      as(roles.sales);
      expect((await listJobTemplates()).map(({ id, manageable }) => ({ id, manageable }))).toEqual([
        { id: shared, manageable: false },
        { id: sales, manageable: true },
      ]);
      expect(await countJobTemplates()).toBe(2);
      expect(await getJobTemplate(legal)).toBeNull();
      expect(await deleteJobTemplateAction(legal)).toMatchObject({ code: "templateNotFound" });
      expect(await deleteJobTemplateAction(shared)).toMatchObject({ code: "notPermitted" });
      expect(await duplicateJobTemplateAction(shared)).toMatchObject({ code: "notPermitted" });
      expect(
        await saveJobTemplateAction(form({ templateId: shared, title: "Anyone", department: "Sales" })),
      ).toMatchObject({ code: "notPermitted" });
      // Neither out of its department, nor into everyone's.
      for (const department of ["Legal", ""]) {
        expect(
          await saveJobTemplateAction(form({ templateId: sales, title: "Seller", department })),
        ).toMatchObject({ code: "scopeDepartment" });
      }
      expect(
        await saveJobTemplateAction(form({ templateId: sales, title: "Senior seller", department: "sales" })),
      ).toMatchObject({ success: true });
      expect((await stored(sales)).title).toBe("Senior seller");
    });

    it("answers for another workspace's template as for none", async () => {
      const other = await createPipelineFixture();
      try {
        const [foreign] = await db
          .insert(jobTemplates)
          .values({ workspaceId: other.workspaceId, name: "Theirs", title: "Theirs" })
          .returning({ id: jobTemplates.id });
        expect(await getJobTemplate(foreign!.id)).toBeNull();
        expect(await deleteJobTemplateAction(foreign!.id)).toMatchObject({ code: "templateNotFound" });
        expect(await saveJobTemplateAction(form({ templateId: foreign!.id, title: "Mine" }))).toMatchObject({
          code: "templateNotFound",
        });
        expect(await listJobTemplates()).toEqual([]);
        expect((await stored(foreign!.id)).title).toBe("Theirs");
      } finally {
        await other.cleanup();
      }
    });
  });

  describe("a job as a template", () => {
    it("keeps its content and its own stages", async () => {
      const { jobId, stages } = await fx.addJob();
      await db
        .update(jobs)
        .set({ department: "Stores", keywords: ["till"], customFields: { cost_center: "42" } })
        .where(eq(jobs.id, jobId));

      const plain = await saveJobAsTemplateAction({ jobId, name: "Plain" });
      if (!plain.success) throw new Error(plain.error);
      // The job never left the default pipeline: neither does its template.
      expect(await stored(plain.templateId)).toMatchObject({
        name: "Plain",
        department: "Stores",
        stages: null,
        content: {
          description: "Synthetic integration fixture",
          keywords: ["till"],
          customFields: { cost_center: "42" },
        },
      });

      await db.update(jobStages).set({ name: "Store visit" }).where(eq(jobStages.id, stages.interview!.id));
      const own = await saveJobAsTemplateAction({ jobId, name: "Own", roleCode: "77" });
      const without = await saveJobAsTemplateAction({ jobId, name: "Without", includeStages: false });
      if (!own.success || !without.success) throw new Error("not saved");
      const kept = await stored(own.templateId);
      expect(kept.roleCode).toBe("77");
      expect(kept.stages).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Store visit", kind: "interview" })]));
      expect((await stored(without.templateId)).stages).toBeNull();

      expect(await saveJobAsTemplateAction({ jobId, name: "OWN" })).toMatchObject({ code: "nameTaken" });
      expect(await saveJobAsTemplateAction({ jobId, name: "  " })).toMatchObject({ code: "nameRequired" });
      expect(await saveJobAsTemplateAction({ jobId: randomUUID(), name: "Ghost" })).toMatchObject({
        code: "jobNotFound",
      });
    });

    it("never puts a confidential job in the library", async () => {
      const { jobId } = await fx.addJob();
      await db.update(jobs).set({ confidential: true }).where(eq(jobs.id, jobId));

      const result = await saveJobAsTemplateAction({ jobId, name: "Quiet" });

      expect(result).toMatchObject({ success: false, code: "jobConfidential" });
      expect(await listJobTemplates()).toEqual([]);
    });
  });

  describe("a job from a template", () => {
    it("starts with the template's stages and what the form sent", async () => {
      const templateId = await save({ title: "Cashier", templateStagesJson: JSON.stringify(STAGES) });
      audit.logAuditEvent.mockClear();

      const created = await createJobAction(
        form({
          title: "Cashier, night shift",
          templateId,
          intent: "draft",
          customFieldsJson: JSON.stringify({ cost_center: "42" }),
        }),
      );

      expect(created).toMatchObject({ success: true });
      expect(created).not.toHaveProperty("templateMissing", true);
      expect(await stagesOf(created.jobId!)).toEqual(STAGES);
      expect(await jobById(created.jobId!)).toMatchObject({
        title: "Cashier, night shift",
        status: "draft",
        customFields: { cost_center: "42" },
      });
      expect(audit.logAuditEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "job.created",
          metadata: expect.objectContaining({ templateId }),
        }),
      );
    });

    it("is still created when the template was deleted or is out of reach", async () => {
      const legal = await save({
        title: "Lawyer",
        department: "Legal",
        templateStagesJson: JSON.stringify(STAGES),
      });
      const customFieldsJson = JSON.stringify({ cost_center: "42" });

      const gone = await createJobAction(
        form({ title: "Cashier", templateId: randomUUID(), intent: "draft", customFieldsJson }),
      );
      as(roles.sales);
      const outOfReach = await createJobAction(
        form({ title: "Seller", department: "Sales", templateId: legal, intent: "draft", customFieldsJson }),
      );

      for (const created of [gone, outOfReach]) {
        expect(created).toMatchObject({ success: true, templateMissing: true });
        expect((await stagesOf(created.jobId!)).map((stage) => stage.kind)).toContain("offer");
      }
    });
  });

  describe("a job from an approved requisition", () => {
    let number = 0;
    async function approved(values: Partial<typeof jobRequisitions.$inferInsert> = {}) {
      number += 1;
      const [row] = await db
        .insert(jobRequisitions)
        .values({
          workspaceId: fx.workspaceId,
          number,
          title: "Night cashier",
          employmentType: "part_time",
          workplaceType: "onsite",
          openings: 3,
          requestedById: fx.userId,
          status: "approved",
          ...values,
        })
        .returning({ id: jobRequisitions.id });
      return row!.id;
    }
    async function open(requisitionId: string, templateId?: string | null) {
      const result = await createJobFromRequisitionAction(requisitionId, templateId);
      if (!result.success) throw new Error(result.error);
      return jobById(result.jobId!);
    }
    const template = () =>
      save({
        title: "Cashier",
        department: "Stores",
        location: "Springfield",
        employmentType: "full_time",
        workplaceType: "remote",
        description: "<p>Serve our customers.</p>",
        salaryMin: "10",
        salaryMax: "20",
        currency: "EUR",
        salaryPeriod: "hourly",
        customFieldsJson: JSON.stringify({ cost_center: "42" }),
        applicationQuestionsJson: JSON.stringify([{ label: "Why us?", type: "text", required: true }]),
        templateStagesJson: JSON.stringify(STAGES),
      });

    it("keeps the template's address only when the same place was approved", async () => {
      const id = await save({
        title: "Shift lead",
        location: "Springfield",
        jobLocationRegion: "IL",
        officeAddress: "1 Main Street, Springfield",
      });
      const own = { location: "Springfield", jobLocationRegion: "IL", officeAddress: "1 Main Street, Springfield" };

      expect(await open(await approved(), id)).toMatchObject(own);
      expect(await open(await approved({ location: "SPRINGFIELD" }), id)).toMatchObject(own);
      expect(await open(await approved({ location: "Shelbyville" }), id)).toMatchObject({
        location: "Shelbyville",
        jobLocationRegion: null,
        officeAddress: null,
      });
    });

    it("takes what was approved, and the rest from the template", async () => {
      const job = await open(await approved({ location: "Shelbyville" }), await template());

      expect(job).toMatchObject({
        title: "Night cashier",
        status: "draft",
        employmentType: "part_time",
        workplaceType: "onsite",
        openings: 3,
        location: "Shelbyville",
        department: "Stores",
        description: "<p>Serve our customers.</p>",
        salaryMin: 10,
        salaryMax: 20,
        currency: "EUR",
        salaryPeriod: "hourly",
        customFields: { cost_center: "42" },
        applicationConfig: { questions: [{ label: "Why us?" }] },
      });
      expect(await stagesOf(job.id)).toEqual(STAGES);
    });

    it("never mixes the approved pay with the template's", async () => {
      const job = await open(
        await approved({ salaryMax: 3000, currency: "USD", salaryPeriod: "monthly" }),
        await template(),
      );

      expect(job).toMatchObject({ salaryMin: null, salaryMax: 3000, currency: "USD", salaryPeriod: "monthly" });
    });

    it("opens as before without a template, or when it is gone", async () => {
      for (const templateId of [undefined, null, randomUUID()]) {
        const job = await open(await approved({ department: "Stores" }), templateId);
        expect(job).toMatchObject({ title: "Night cashier", description: "", department: "Stores", salaryMax: null });
        expect((await stagesOf(job.id)).map((stage) => stage.kind)).toContain("offer");
      }
    });
  });

  it("removes the library with its workspace and keeps it when its author leaves", async () => {
    const author = await addMember(fx.workspaceId, "owner", "author");
    ctx.userId = author;
    const id = await save({ title: "Cashier" });
    await removeUsers([author]);
    expect(await stored(id)).toMatchObject({ createdById: null, updatedById: null });

    const other = await createPipelineFixture();
    await db.insert(jobTemplates).values({ workspaceId: other.workspaceId, name: "Theirs", title: "Theirs" });
    await other.cleanup();
    expect(
      await db
        .select()
        .from(jobTemplates)
        .where(and(eq(jobTemplates.workspaceId, other.workspaceId))),
    ).toEqual([]);
  });
});
