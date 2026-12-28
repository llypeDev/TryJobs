import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";

import { customRoles, db, externalReferences, jobTemplates } from "@tryjobs/db";

import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

import type { PandapeClient } from "../client";

/**
 * Pandapé models and processes as templates, against a real Postgres. The
 * Pandapé API is the only thing replaced.
 */
const ctx = vi.hoisted(() => ({ workspaceId: "", userId: "", roleKey: "owner" }));
const pandape = vi.hoisted(() => ({ client: {} as unknown }));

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
vi.mock("@/lib/audit-log", () => ({ logAuditEvent: vi.fn(async () => undefined) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("../client", async (original) => ({
  ...(await original<typeof import("../client")>()),
  createPandapeClient: () => pandape.client,
}));

import { deleteJobTemplateAction } from "@/features/job-templates/actions";

import { PandapeApiError } from "../client";
import {
  importPandapeTemplatesAction,
  listPandapeRolesAction,
  readPandapeRolesAction,
} from "./actions";

const credentials = { clientId: "synthetic-client", clientSecret: "synthetic-secret" };

type Draft = Parameters<typeof importPandapeTemplatesAction>[0]["drafts"][number];

function draft(ids: number[], changes: Partial<Draft> = {}): Draft {
  return {
    key: `model:${ids[0]}`,
    ids,
    name: "Cashier",
    title: "Cashier",
    roleCode: null,
    employmentType: "full_time",
    workplaceType: "onsite",
    education: null,
    keywords: [],
    introduction: "<p>Serve our customers.</p>",
    sections: [],
    questions: [],
    stages: null,
    ...changes,
  };
}

describe.skipIf(!runPipelineIntegration)("Pandapé templates (database)", () => {
  const roles = { sales: `sales-${randomUUID().slice(0, 8)}`, opener: `opener-${randomUUID().slice(0, 8)}` };
  let fx: PipelineFixture;

  const templates = () =>
    db
      .select()
      .from(jobTemplates)
      .where(eq(jobTemplates.workspaceId, fx.workspaceId))
      .orderBy(jobTemplates.name);
  const references = () =>
    db
      .select({ externalId: externalReferences.externalId, entityId: externalReferences.entityId })
      .from(externalReferences)
      .where(and(eq(externalReferences.workspaceId, fx.workspaceId), eq(externalReferences.entity, "job_template")))
      .orderBy(externalReferences.externalId);
  async function bring(drafts: Draft[], department: string | null = null) {
    const result = await importPandapeTemplatesAction({ drafts, department });
    if (!result.ok) throw new Error(result.error);
    return result.outcomes;
  }

  beforeAll(async () => {
    fx = await createPipelineFixture();
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.userId;
    await db.insert(customRoles).values([
      {
        workspaceId: fx.workspaceId,
        key: roles.sales,
        name: "Sales",
        permissions: ["jobs:view", "templates:manage"],
        scope: { jobAccess: "all", departments: ["Sales"], regions: [] },
      },
      {
        workspaceId: fx.workspaceId,
        key: roles.opener,
        name: "Opener",
        permissions: ["jobs:view", "jobs:create"],
        scope: { jobAccess: "all", departments: [], regions: [] },
      },
    ]);
  });
  afterAll(async () => {
    await fx?.cleanup();
  });
  beforeEach(async () => {
    ctx.roleKey = "owner";
    await db.delete(jobTemplates).where(eq(jobTemplates.workspaceId, fx.workspaceId));
    await db.delete(externalReferences).where(eq(externalReferences.workspaceId, fx.workspaceId));
  });

  it("goes from Pandapé's lists to templates, and recognises them the next time", async () => {
    const models: Record<number, string> = {
      1: "CAIXA - ACME 16",
      2: "PCD - CAIXA - ACME 16",
      3: "GERENTE - ACME 17",
      4: "ESTOQUISTA - ACME 18",
    };
    pandape.client = {
      listModels: async () =>
        Object.entries(models).map(([id, name]) => ({ idVacancyTemplate: Number(id), name })),
      listProcesses: async () => [
        { idVacancy: 90, job: "Analista de Dados", status: 3, publishedDate: "2026-11-02T00:00:00", insertDate: null },
        { idVacancy: 91, job: "Analista de Dados", status: 4, publishedDate: "2026-12-02T00:00:00", insertDate: null },
      ],
      readModel: async (id: number) => ({
        job: models[id]!.replace(/^PCD - | - ACME \d+$/g, ""),
        description: "Venha!\nREQUISITOS:\n- Ensino médio;\n- Gostar de <gente>.",
        idWorkMethod: 1,
      }),
      readProcess: async () => ({ idVacancy: 90, job: "Analista de Dados", description: "Olhar números." }),
      listFolders: async () => [{ idVacancyFolder: 1, name: "Inscritos", sort: 1 }],
      listQuestions: async (id: number) => [
        { idQuestionnaireQuestion: id * 10, type: 2, question: "Turno?", answers: [{ answer: "Dia" }, { answer: "Noite" }] },
      ],
    } as unknown as PandapeClient;

    const listed = await listPandapeRolesAction(credentials);
    if (!listed.ok) throw new Error(listed.error);
    const cashier = listed.roles.find((role) => role.label === "Caixa")!;
    expect(cashier).toMatchObject({ code: "16", ids: [1, 2], templateId: null, inLibrary: false });
    // A deleted process says nothing about the role: its date does not count either.
    expect(listed.roles.find((role) => role.source === "process")).toMatchObject({
      label: "Analista de Dados",
      ids: [90],
      lastUsedAt: new Date("2026-11-02T00:00:00").toISOString(),
    });

    const read = await readPandapeRolesAction({
      ...credentials,
      roles: listed.roles.map(({ key, source, label, code, ids }) => ({ key, source, label, code, ids })),
    });
    if (!read.ok) throw new Error(read.error);
    const outcomes = await bring(
      read.readings.map((reading) => ({ ...reading.draft!, stages: [{ name: "Inscritos", kind: "applied" }] })),
    );
    expect(outcomes.map((outcome) => outcome.outcome)).toEqual(["created", "created", "created", "created"]);

    const stored = await templates();
    expect(stored.map((template) => template.name)).toEqual(["Analista de Dados", "Caixa", "Estoquista", "Gerente"]);
    expect(stored[1]).toMatchObject({
      title: "Caixa",
      roleCode: "16",
      stages: [{ name: "Inscritos", kind: "applied" }],
      createdById: fx.userId,
      content: {
        workplaceType: "onsite",
        description: "<p>Venha!</p>",
        contentSections: [
          { title: "Requisitos", body: "<ul><li>Ensino médio</li><li>Gostar de &lt;gente&gt;.</li></ul>" },
        ],
        applicationConfig: {
          questions: [{ label: "Turno?", type: "select", options: ["Dia", "Noite"], required: true }],
        },
      },
    });

    const again = await listPandapeRolesAction(credentials);
    if (!again.ok) throw new Error(again.error);
    expect(again.roles.every((role) => role.templateId !== null && role.inLibrary)).toBe(true);
    expect(again.roles.find((role) => role.label === "Caixa")?.templateId).toBe(stored[1]!.id);
  });

  it("never brings a role twice: one known id is enough", async () => {
    const [first] = await bring([draft([1, 2])]);
    const again = await bring([draft([2, 3], { name: "Cashier again" }), draft([1, 2])]);

    expect(first).toMatchObject({ outcome: "created", name: "Cashier" });
    const known = { outcome: "skipped", name: "Cashier", templateId: (first as { templateId: string }).templateId };
    expect(again).toEqual([
      { key: "model:2", ...known },
      { key: "model:1", ...known },
    ]);
    // The refused one left nothing behind, not even the id nobody had.
    expect(await templates()).toHaveLength(1);
    expect((await references()).map((row) => row.externalId)).toEqual(["1", "2"]);
  });

  it("creates each role once when two people import at the same time", async () => {
    const drafts = [draft([1]), draft([2], { name: "Driver", title: "Driver" })];
    const [one, two] = await Promise.all([bring(drafts), bring(drafts)]);

    for (const index of [0, 1]) {
      expect([one[index]!.outcome, two[index]!.outcome].sort()).toEqual(["created", "skipped"]);
    }
    expect((await templates()).map((template) => template.name)).toEqual(["Cashier", "Driver"]);
  });

  it("brings a deleted template back, and finds a free name for a taken one", async () => {
    const [first] = await bring([draft([1])]);
    expect(await deleteJobTemplateAction((first as { templateId: string }).templateId)).toEqual({ success: true });
    expect(await references()).toEqual([]);

    const outcomes = await bring([
      draft([1]),
      draft([2], { name: "CASHIER", roleCode: "17" }),
      draft([3], { roleCode: "17" }),
      draft([4]),
    ]);

    expect(outcomes.map((outcome) => outcome.name)).toEqual(["Cashier", "CASHIER (17)", "Cashier (2)", "Cashier (3)"]);
    expect(outcomes.every((outcome) => outcome.outcome === "created")).toBe(true);
  });

  it("cleans the text, and reports a draft it cannot use without losing the others", async () => {
    const outcomes = await bring([
      draft([1], {
        introduction: '<p onclick="steal()">Hello</p><script>steal()</script>',
        sections: [{ title: "Pay", body: '<a href="javascript:steal()">More</a>' }],
        stages: [
          { name: "Hired", kind: "hired" },
          { name: "New", kind: "applied" },
        ],
      }),
      draft([2], { name: "No entry", stages: [{ name: "Hired", kind: "hired" }] }),
      draft([3], { name: "Bad question", questions: [{ label: "", type: "text" }] }),
      draft([4], { name: "Driver", title: "Driver" }),
    ]);

    expect(new Map(outcomes.map((outcome) => [outcome.name, outcome.outcome]))).toEqual(
      new Map([
        ["No entry", "failed"],
        ["Bad question", "failed"],
        ["Cashier", "created"],
        ["Driver", "created"],
      ]),
    );
    const [cashier] = await templates();
    expect(JSON.stringify(cashier!.content)).not.toMatch(/steal|<script|onclick/i);
    expect(cashier).toMatchObject({ content: { description: "<p>Hello</p>" } });
    // Outcomes always close a pipeline, whatever order they came in.
    expect((cashier!.stages as Array<{ name: string }>).map((stage) => stage.name)).toEqual(["New", "Hired"]);
  });

  it("answers to the library's permission and department scope", async () => {
    ctx.roleKey = roles.opener;
    expect(await importPandapeTemplatesAction({ drafts: [draft([1])], department: null })).toMatchObject({ ok: false });
    expect(await listPandapeRolesAction(credentials)).toMatchObject({ ok: false });

    ctx.roleKey = roles.sales;
    for (const department of [null, "Legal"]) {
      expect(await importPandapeTemplatesAction({ drafts: [draft([1])], department })).toMatchObject({ ok: false });
    }
    expect(await templates()).toEqual([]);
    await bring([draft([1])], "Sales");
    expect((await templates())[0]).toMatchObject({ department: "Sales" });
  });

  it("says when trying again helps", async () => {
    const refuse = (code: "rateLimited" | "invalidCredentials") => {
      pandape.client = { listModels: () => Promise.reject(new PandapeApiError(code)) };
      return listPandapeRolesAction(credentials);
    };
    expect(await refuse("rateLimited")).toMatchObject({ ok: false, retry: true });
    const refused = await refuse("invalidCredentials");
    expect(refused).toMatchObject({ ok: false });
    expect(refused).not.toHaveProperty("retry");
  });
});
