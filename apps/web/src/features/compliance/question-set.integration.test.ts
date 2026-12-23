import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

import { db, jobs, workspaceSettings } from "@tryjobs/db";

import { createPipelineFixture, runPipelineIntegration, type PipelineFixture } from "@/test-support/pipeline-fixture";

const mocks = vi.hoisted(() => ({ requirePermission: vi.fn(), logAuditEvent: vi.fn(async () => undefined) }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/workspaces/permissions-server", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/lib/audit-log", () => ({ logAuditEvent: mocks.logAuditEvent }));
vi.mock("@/lib/public-urls", () => ({ revalidatePublicBoard: vi.fn() }));
vi.mock("@/i18n/server", () => ({ getTranslations: async () => (key: string) => key }));

import { getPublicJobApplicationContext } from "@/features/applications/data";

import { saveHiringComplianceSettingsAction } from "./actions";
import { DEFAULT_CUSTOM_QUESTIONS, defaultHiringComplianceSettings } from "./config";

/** The question set from the settings page to the public application form, against a real Postgres. */
describe.skipIf(!runPipelineIntegration)("self-identification question set (database)", () => {
  let fx: PipelineFixture;
  let jobSlug: string;

  beforeAll(async () => {
    fx = await createPipelineFixture();
    // This job asks the questions although the workspace has them off by default.
    [{ slug: jobSlug }] = await db
      .update(jobs)
      .set({ status: "open", applicationConfig: { questions: [], compliance: { selfIdentification: true } } })
      .where(eq(jobs.id, fx.jobId))
      .returning({ slug: jobs.slug });
    mocks.requirePermission.mockResolvedValue({
      organization: { id: fx.workspaceId, slug: fx.workspaceId },
      user: { id: fx.userId, email: "owner@example.test" },
    });
  });
  afterAll(async () => {
    await fx?.cleanup();
  });
  beforeEach(async () => {
    await db.delete(workspaceSettings).where(eq(workspaceSettings.organizationId, fx.workspaceId));
  });

  const form = async (locale?: string) => (await getPublicJobApplicationContext({ jobSlug, locale }))?.selfIdForm;
  const careerSite = (careerPageConfig: Record<string, unknown>) =>
    db.insert(workspaceSettings).values({ organizationId: fx.workspaceId, careerPageConfig });

  it("asks the Brazilian questions until a workspace with a Portuguese career site chooses a set", async () => {
    expect((await form())?.region).toBe("br");

    await careerSite({ language: "pt-BR", headline: "Venha trabalhar com a gente" });
    expect((await form("en"))?.questions.map((question) => question.key)).toEqual(["gender", "race", "disability"]);
  });

  it("keeps the American questions for a career site in English that never chose a set", async () => {
    await careerSite({ language: "en" });
    expect((await form())?.region).toBe("us");
  });

  it("saves the set and the topics switched off, without touching the rest of the career page", async () => {
    await careerSite({ language: "en", headline: "Join us" });

    const saved = await saveHiringComplianceSettingsAction({
      selfIdentification: { enabled: true, region: "br", skipped: ["ethnicity"], custom: DEFAULT_CUSTOM_QUESTIONS },
    });
    expect(saved).toEqual({ ok: true });

    const asked = await form("pt-BR");
    expect(asked?.region).toBe("br");
    expect(asked?.questions.map((question) => question.key)).toEqual(["gender", "disability"]);

    const [row] = await db
      .select({ config: workspaceSettings.careerPageConfig })
      .from(workspaceSettings)
      .where(eq(workspaceSettings.organizationId, fx.workspaceId));
    expect(row?.config).toMatchObject({ language: "en", headline: "Join us" });
    expect(mocks.logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          selfIdentificationRegion: "br",
          selfIdentificationSkipped: ["ethnicity"],
        }),
      }),
    );
  });

  it("saving only a notice does not choose the American set for a Portuguese career site", async () => {
    await careerSite({ language: "pt-BR" });
    const { notices } = defaultHiringComplianceSettings;
    expect(await saveHiringComplianceSettingsAction({ notices })).toEqual({ ok: true });
    expect((await form())?.region).toBe("br");
  });
});
