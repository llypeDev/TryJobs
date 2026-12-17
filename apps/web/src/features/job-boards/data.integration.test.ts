import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";

import { db, jobBoardSettings, workspaceSettings } from "@tryjobs/db";

import { createPipelineFixture, runPipelineIntegration, type PipelineFixture } from "@/test-support/pipeline-fixture";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/audit-log", () => ({ logAuditEvent: vi.fn(async () => undefined) }));
vi.mock("@/features/demo/assert-not-demo", () => ({ assertNotDemo: vi.fn() }));
const auth = vi.hoisted(() => ({ requirePermission: vi.fn() }));
vi.mock("@/features/workspaces/permissions-server", () => auth);
vi.mock("@/i18n/server", () => ({ getTranslations: async () => (key: string) => key }));

import { saveJobFeedSettingsAction } from "@/features/job-feeds/actions";

import { saveJobBoardSettingsAction } from "./actions";
import { getJobBoardSettings, recordJobBoardRead } from "./data";

/** Job board settings against a real Postgres. */
describe.skipIf(!runPipelineIntegration)("job board settings (database)", () => {
  let fx: PipelineFixture;
  const save = (input: Partial<Parameters<typeof saveJobBoardSettingsAction>[0]> & { board: string }) =>
    saveJobBoardSettingsAction({ enabled: true, contactEmail: "", companyId: "", accountUrl: "", ...input });
  const legacy = (values: Partial<typeof workspaceSettings.$inferInsert>) =>
    db
      .insert(workspaceSettings)
      .values({ organizationId: fx.workspaceId, ...values })
      .onConflictDoUpdate({ target: workspaceSettings.organizationId, set: values });

  beforeAll(async () => {
    fx = await createPipelineFixture();
    auth.requirePermission.mockResolvedValue({
      organization: { id: fx.workspaceId },
      user: { id: fx.userId, email: "owner@example.test" },
    });
  });
  beforeEach(async () => {
    await db.delete(jobBoardSettings).where(eq(jobBoardSettings.workspaceId, fx.workspaceId));
    await legacy({ jobFeedsEnabled: false, jobFeedContactEmail: null, jobFeedLinkedinCompanyId: null });
  });
  afterAll(async () => {
    await fx.cleanup();
  });

  it("starts with every site off", async () => {
    const settings = await getJobBoardSettings(fx.workspaceId);
    expect(Object.values(settings).some((item) => item.enabled)).toBe(false);
  });

  it("keeps LinkedIn on for a workspace that turned feeds on in 0.7.0, and only LinkedIn", async () => {
    await legacy({ jobFeedsEnabled: true, jobFeedContactEmail: "jobs@example.test", jobFeedLinkedinCompanyId: "42" });
    const before = await getJobBoardSettings(fx.workspaceId);
    expect(before.linkedin).toMatchObject({ enabled: true, companyId: "42", contactEmail: "jobs@example.test" });
    expect(before.jooble.enabled).toBe(false);

    // Turning the generic feed off later must not take LinkedIn with it.
    expect(await saveJobFeedSettingsAction({ enabled: false, contactEmail: "" })).toEqual({ ok: true });
    const after = await getJobBoardSettings(fx.workspaceId);
    expect(after.linkedin).toMatchObject({ enabled: true, companyId: "42", contactEmail: "jobs@example.test" });
  });

  it("does not turn LinkedIn on when the generic feed is turned on", async () => {
    expect(await saveJobFeedSettingsAction({ enabled: true, contactEmail: "" })).toEqual({ ok: true });
    expect((await getJobBoardSettings(fx.workspaceId)).linkedin.enabled).toBe(false);
  });

  it("asks for what each site needs before turning it on", async () => {
    expect(await save({ board: "linkedin" })).toEqual({ ok: false, error: "companyIdRequired" });
    expect(await save({ board: "linkedin", companyId: "42" })).toEqual({ ok: false, error: "contactEmailRequired" });
    expect(await save({ board: "indeed" })).toEqual({ ok: false, error: "contactEmailRequired" });
    expect(await save({ board: "jooble" })).toEqual({ ok: true });
    expect(await save({ board: "google" })).toEqual({ ok: false, error: "invalidInput" });
    expect(await save({ board: "nope" })).toEqual({ ok: false, error: "invalidInput" });
  });

  it("validates details and stores only what the site uses", async () => {
    expect(await save({ board: "infojobs", accountUrl: "javascript:alert(1)" })).toEqual({ ok: false, error: "invalidAccountUrl" });
    expect(await save({ board: "linkedin", companyId: "acme", contactEmail: "a@example.test" })).toEqual({ ok: false, error: "invalidCompanyId" });
    expect(await save({ board: "infojobs", accountUrl: "https://example.test/acme", companyId: "42" })).toEqual({ ok: true });
    expect((await getJobBoardSettings(fx.workspaceId)).infojobs).toMatchObject({
      enabled: true,
      accountUrl: "https://example.test/acme",
      companyId: null,
    });
  });

  it("records a read at most every five minutes and keeps the settings", async () => {
    await save({ board: "jooble", contactEmail: "jobs@example.test" });
    const at = (iso: string) => new Date(iso);
    const record = async (iso: string, reader: string) =>
      recordJobBoardRead(fx.workspaceId, "jooble", (await getJobBoardSettings(fx.workspaceId)).jooble, reader, at(iso));
    await record("2026-12-17T12:00:00Z", "JoobleBot");
    await record("2026-12-17T12:03:00Z", "Other");
    let [row] = await db
      .select()
      .from(jobBoardSettings)
      .where(and(eq(jobBoardSettings.workspaceId, fx.workspaceId), eq(jobBoardSettings.board, "jooble")));
    expect(row).toMatchObject({ lastReadAt: at("2026-12-17T12:00:00Z"), lastReadBy: "JoobleBot", enabled: true });
    await record("2026-12-17T12:06:00Z", "JoobleBot");
    [row] = await db
      .select()
      .from(jobBoardSettings)
      .where(and(eq(jobBoardSettings.workspaceId, fx.workspaceId), eq(jobBoardSettings.board, "jooble")));
    expect(row).toMatchObject({ lastReadAt: at("2026-12-17T12:06:00Z"), contactEmail: "jobs@example.test" });
  });
});
