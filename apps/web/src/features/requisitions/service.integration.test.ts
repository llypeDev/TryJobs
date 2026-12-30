import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";

import {
  db,
  jobRequisitionApprovals,
  jobRequisitions,
  jobTemplates,
  jobs,
  member,
  notifications,
  user,
  workspaceSettings,
} from "@tryjobs/db";

import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

/**
 * Requisitions against a real Postgres: numbering, the approval round record,
 * the refusals, the publish gate and filling through the job lifecycle.
 */
const webhook = vi.hoisted(() => ({ emitWebhookEvent: vi.fn(async () => undefined) }));
vi.mock("@/server/webhooks/emit", () => webhook);
vi.mock("@/lib/audit-log", () => ({ logAuditEvent: vi.fn(async () => undefined) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { changeJobStatus } from "@/features/jobs/lifecycle";

import {
  cancelRequisition,
  createRequisition,
  decideRequisition,
  getRequisition,
  listRequisitions,
  memberRequisitionActor,
  serializeRequisition,
  submitRequisition,
  updateRequisition,
  withdrawRequisitionApproval,
  type RequisitionActor,
} from "./service";
import { requisitionCreateSchema } from "./shared";
import { getRequisitionTemplate, listRequisitionTemplates } from "./templates";

describe.skipIf(!runPipelineIntegration)("requisitions (database)", () => {
  let fx: PipelineFixture;
  const tag = randomUUID().slice(0, 8);
  const users = {
    admin: `admin-${tag}`,
    recruiter: `recruiter-${tag}`,
    viewer: `viewer-${tag}`,
  };
  const actors: Record<keyof typeof users, RequisitionActor> = {} as never;

  beforeAll(async () => {
    fx = await createPipelineFixture();
    const roles: Array<[keyof typeof users, string]> = [
      ["admin", "admin"],
      ["recruiter", "recruiter"],
      ["viewer", "viewer"],
    ];
    for (const [key, role] of roles) {
      const id = users[key];
      await db.insert(user).values({ id, name: id, email: `${id}@example.test`, createdAt: new Date(), updatedAt: new Date() });
      await db.insert(member).values({
        id: `member-${id}`,
        organizationId: fx.workspaceId,
        userId: id,
        role,
        status: "active",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      actors[key] = (await memberRequisitionActor(fx.workspaceId, id))!;
    }
  });
  afterAll(async () => {
    await db.delete(jobRequisitions).where(eq(jobRequisitions.workspaceId, fx.workspaceId));
    await fx?.cleanup();
    for (const id of Object.values(users)) await db.delete(user).where(eq(user.id, id));
  });
  beforeEach(() => webhook.emitWebhookEvent.mockClear());

  const input = (title: string) => requisitionCreateSchema.parse({ title, department: "Engineering", openings: 2 });

  it("numbers requisitions per workspace and refuses roles without requisitions:request", async () => {
    const first = await createRequisition(actors.recruiter, input("Backend engineer"));
    const second = await createRequisition(actors.recruiter, input("Frontend engineer"));
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second.requisition.number).toBe(first.requisition.number + 1);
    expect(webhook.emitWebhookEvent).toHaveBeenCalledWith(
      fx.workspaceId,
      "requisition.created",
      expect.objectContaining({ requisition: expect.objectContaining({ id: first.requisition.id }) }),
      expect.anything(),
    );

    const refused = await createRequisition(actors.viewer, input("Not allowed"));
    expect(refused).toEqual({ ok: false, code: "notPermitted" });
  });

  it("records every approval round: request, refusals, rejection, resubmission, approval", async () => {
    const created = await createRequisition(actors.recruiter, input("Data analyst"));
    if (!created.ok) throw new Error(created.code);
    const id = created.requisition.id;

    expect(await submitRequisition(actors.recruiter, id, users.recruiter)).toEqual({ ok: false, code: "approverIsRequester" });
    expect(await submitRequisition(actors.recruiter, id, users.viewer)).toEqual({ ok: false, code: "approverNotEligible" });

    const sent = await submitRequisition(actors.recruiter, id, users.admin);
    expect(sent.ok).toBe(true);
    const [notice] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, users.admin), eq(notifications.type, "requisition.approval_requested")));
    expect(notice).toBeDefined();

    expect(await updateRequisition(actors.recruiter, id, { openings: 3 })).toEqual({ ok: false, code: "requisitionNotEditable" });
    expect(await decideRequisition(actors.admin, id, "rejected")).toEqual({ ok: false, code: "commentRequired" });

    const rejected = await decideRequisition(actors.admin, id, "rejected", "Budget is frozen until Q2.");
    expect(rejected.ok && rejected.requisition.status).toBe("rejected");

    expect((await updateRequisition(actors.recruiter, id, { openings: 1 })).ok).toBe(true);
    expect((await submitRequisition(actors.recruiter, id, users.admin)).ok).toBe(true);
    const approved = await decideRequisition(actors.admin, id, "approved");
    expect(approved.ok && approved.requisition.status).toBe("approved");
    expect(await decideRequisition(actors.admin, id, "approved")).toEqual({ ok: false, code: "approvalNotFound" });

    const detail = await getRequisition(actors.viewer, id);
    if (!detail.ok) throw new Error(detail.code);
    expect(detail.detail.rounds.map((round) => [round.status, round.decidedBy?.id ?? null, round.comment])).toEqual([
      ["rejected", users.admin, "Budget is frozen until Q2."],
      ["approved", users.admin, null],
    ]);
  });

  it("withdraws a pending round back to draft and cancels requisitions", async () => {
    const created = await createRequisition(actors.recruiter, input("Designer"));
    if (!created.ok) throw new Error(created.code);
    const id = created.requisition.id;
    await submitRequisition(actors.recruiter, id, users.admin);
    const withdrawn = await withdrawRequisitionApproval(actors.recruiter, id);
    expect(withdrawn.ok && withdrawn.requisition.status).toBe("draft");
    const rounds = await db.select().from(jobRequisitionApprovals).where(eq(jobRequisitionApprovals.requisitionId, id));
    expect(rounds.map((round) => [round.status, round.decidedById])).toEqual([["cancelled", users.recruiter]]);

    const cancelled = await cancelRequisition(actors.recruiter, id);
    expect(cancelled.ok && cancelled.requisition.status).toBe("cancelled");
    expect(await cancelRequisition(actors.recruiter, id)).toEqual({ ok: false, code: "requisitionNotCancellable" });
  });

  describe("started from a job template", () => {
    /** Asks for headcount and cannot open jobs. */
    const asker = (departments: string[] = []): RequisitionActor => ({
      ...actors.recruiter,
      permissions: ["requisitions:view", "requisitions:request"],
      scope: { jobAccess: "all", departments, regions: [] },
    });
    let library: Record<"shared" | "sales" | "foreign", string>;
    let other: PipelineFixture;

    beforeAll(async () => {
      other = await createPipelineFixture();
      const template = async (name: string, values: Partial<typeof jobTemplates.$inferInsert> = {}) =>
        (
          await db
            .insert(jobTemplates)
            .values({ workspaceId: fx.workspaceId, name, title: name, ...values })
            .returning({ id: jobTemplates.id })
        )[0]!.id;
      library = {
        shared: await template("Cashier", {
          content: {
            employmentType: "part_time",
            salaryMin: 1800,
            currency: "USD",
            salaryPeriod: "monthly",
            description: '<p onclick="x()">Serve our customers.</p><script>x()</script>',
            contentSections: [
              { id: "a", title: "Requirements", body: "<ul><li>Weekends</li></ul>" },
              { id: "b", title: "Benefits", body: "<p> </p>" },
            ],
          },
        }),
        sales: await template("Seller", { department: "Sales" }),
        foreign: await template("Theirs", { workspaceId: other.workspaceId }),
      };
    });
    afterAll(() => other?.cleanup());

    it("offers the library to whoever asks for headcount, within their departments", async () => {
      const names = async (actor: RequisitionActor) =>
        (await listRequisitionTemplates(actor)).map((option) => option.name);
      expect(await names(asker())).toEqual(["Cashier", "Seller"]);
      expect(await names(asker(["sales"]))).toEqual(["Cashier", "Seller"]);
      expect(await names(asker(["Legal"]))).toEqual(["Cashier"]);
      expect(await names(actors.viewer)).toEqual([]);

      expect(await getRequisitionTemplate(asker(["Sales"]), library.sales)).toMatchObject({ name: "Seller" });
      for (const [actor, id] of [
        [asker(["Legal"]), library.sales],
        [asker(), library.foreign],
        [asker(), "not-an-id"],
        [asker(), null],
        [actors.viewer, library.shared],
      ] as const) {
        expect(await getRequisitionTemplate(actor, id)).toBeNull();
      }
    });

    it("brings the answers of the form and a safe text to read", async () => {
      expect(await getRequisitionTemplate(asker(), library.shared)).toMatchObject({
        id: library.shared,
        name: "Cashier",
        fields: { title: "Cashier", employmentType: "part_time", salaryMin: "1800", currency: "USD" },
        preview: [
          { title: null, html: "<p>Serve our customers.</p>" },
          { title: "Requirements", html: "<ul><li>Weekends</li></ul>" },
        ],
      });
    });

    it("remembers the template, and does without one it cannot reach", async () => {
      const ask = async (actor: RequisitionActor, jobTemplateId?: string | null) => {
        const created = await createRequisition(
          actor,
          requisitionCreateSchema.parse({ title: "Cashier", department: actor.scope.departments[0] }),
          { jobTemplateId },
        );
        if (!created.ok) throw new Error(created.code);
        return created.requisition;
      };
      const requisition = await ask(asker(), library.shared);
      expect(requisition.jobTemplateId).toBe(library.shared);
      const detail = await getRequisition(actors.viewer, requisition.id);
      expect(detail.ok && detail.detail.template).toEqual({ id: library.shared, name: "Cashier" });
      // It is the dashboard's: the API and the webhooks keep their shape.
      expect(serializeRequisition(requisition)).not.toHaveProperty("jobTemplateId");

      for (const [actor, id] of [
        [asker(), undefined],
        [asker(), null],
        [asker(), randomUUID()],
        [asker(), library.foreign],
        [asker(["Legal"]), library.sales],
      ] as const) {
        expect((await ask(actor, id)).jobTemplateId).toBeNull();
      }
    });

    it("changes the template only when the form does", async () => {
      const created = await createRequisition(asker(), input("Seller"), { jobTemplateId: library.sales });
      if (!created.ok) throw new Error(created.code);
      const edit = async (actor: RequisitionActor, jobTemplateId?: string | null) => {
        const updated = await updateRequisition(actor, created.requisition.id, { openings: 4 }, { jobTemplateId });
        if (!updated.ok) throw new Error(updated.code);
        return updated.requisition.jobTemplateId;
      };
      // Out of reach of the person editing now, and not touched by them.
      const engineer = asker(["Engineering"]);
      expect(await edit(engineer)).toBe(library.sales);
      expect(await edit(engineer, library.sales)).toBe(library.sales);
      expect(await edit(asker(), library.shared)).toBe(library.shared);
      expect(await edit(asker(), null)).toBeNull();
    });

    it("outlives the template", async () => {
      const [gone] = await db
        .insert(jobTemplates)
        .values({ workspaceId: fx.workspaceId, name: "Short-lived", title: "Short-lived" })
        .returning({ id: jobTemplates.id });
      const created = await createRequisition(asker(), input("Short-lived"), { jobTemplateId: gone!.id });
      if (!created.ok) throw new Error(created.code);
      await db.delete(jobTemplates).where(eq(jobTemplates.id, gone!.id));

      const detail = await getRequisition(asker(), created.requisition.id);
      expect(detail.ok && detail.detail).toMatchObject({
        template: null,
        requisition: { title: "Short-lived", jobTemplateId: null },
      });
    });
  });

  it("gates a job's first publication on an approved requisition and fills it when the job is filled", async () => {
    await db
      .insert(workspaceSettings)
      .values({ organizationId: fx.workspaceId, requireRequisitionToPublish: true })
      .onConflictDoUpdate({ target: workspaceSettings.organizationId, set: { requireRequisitionToPublish: true } });

    const { jobId } = await fx.addJob();
    await db.update(jobs).set({ status: "draft", publishedAt: null }).where(eq(jobs.id, jobId));
    const actor = { userId: users.admin, email: null };
    const blocked = await changeJobStatus({ workspaceId: fx.workspaceId, jobId, status: "open", actor, source: "dashboard" });
    expect(blocked).toEqual({ ok: false, code: "requisitionRequired" });

    const created = await createRequisition(actors.recruiter, input("Support lead"));
    if (!created.ok) throw new Error(created.code);
    await submitRequisition(actors.recruiter, created.requisition.id, users.admin);
    await decideRequisition(actors.admin, created.requisition.id, "approved");
    await db.update(jobs).set({ requisitionId: created.requisition.id }).where(eq(jobs.id, jobId));

    const opened = await changeJobStatus({ workspaceId: fx.workspaceId, jobId, status: "open", actor, source: "dashboard" });
    expect(opened.ok).toBe(true);
    const closed = await changeJobStatus({
      workspaceId: fx.workspaceId,
      jobId,
      status: "closed",
      closedReason: "filled",
      actor,
      source: "dashboard",
    });
    expect(closed.ok).toBe(true);
    const [row] = await db.select().from(jobRequisitions).where(eq(jobRequisitions.id, created.requisition.id));
    expect(row?.status).toBe("filled");

    const listed = await listRequisitions(actors.viewer, { status: "filled" });
    expect(listed.ok && listed.items.map((item) => item.id)).toContain(created.requisition.id);
  });
});
