import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";

import {
  applicationAnswers,
  applicationQuestions,
  applications,
  candidateFiles,
  candidates,
  consentRecords,
  db,
  jobBoardSettings,
  jobs,
  workspaceSettings,
} from "@tryjobs/db";

import { createPipelineFixture, runPipelineIntegration, type PipelineFixture } from "@/test-support/pipeline-fixture";

/**
 * Applications made on a job site (Indeed Apply, Talent Apply), through the
 * real routes and a real Postgres. Stored files live in memory.
 *
 *   RUN_PIPELINE_STAGE_INTEGRATION=1 DATABASE_URL=... pnpm --filter web exec vitest run \
 *     src/features/job-boards/apply/apply.integration.test.ts
 */
const mocks = vi.hoisted(() => ({
  files: new Map<string, Uint8Array>(),
  requirePermission: vi.fn(),
  sendApplicationReceivedEmails: vi.fn(async () => undefined),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/audit-log", () => ({ logAuditEvent: vi.fn(async () => undefined) }));
vi.mock("@/features/demo/assert-not-demo", () => ({ assertNotDemo: vi.fn() }));
vi.mock("@/features/workspaces/permissions-server", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/i18n/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/server/webhooks/emit", () => ({ emitWebhookEvent: vi.fn(async () => undefined) }));
vi.mock("@/features/applications/intake-jobs", () => ({ runApplicationIntakeJobs: vi.fn(async () => undefined) }));
vi.mock("@/features/applications/notifications", () => ({
  sendApplicationReceivedEmails: mocks.sendApplicationReceivedEmails,
}));
vi.mock("@/lib/storage", () => ({
  storageProvider: "local",
  storage: {
    put: async (key: string, content: Buffer) => void mocks.files.set(key, new Uint8Array(content)),
    read: async (key: string) => {
      const bytes = mocks.files.get(key);
      if (!bytes) throw new Error("not found");
      return bytes;
    },
    delete: async (key: string) => void mocks.files.delete(key),
  },
}));

import { GET as questionsRoute } from "@/app/api/job-boards/[board]/apply/[workspaceSlug]/questions/[jobId]/route";
import { POST as applyRoute } from "@/app/api/job-boards/[board]/apply/[workspaceSlug]/route";
import { buildJobFeed } from "@/features/job-feeds/build";
import { loadJobFeed } from "@/features/job-feeds/data";
import { readApplicationOrigin } from "@/lib/application-attribution";

import { saveJobBoardApplyAction, saveJobBoardSettingsAction } from "../actions";
import { getJobBoard } from "../catalog";
import { getJobBoardSettings, jobBoardApplyContext } from "../data";
import { PRIVACY_QUESTION_ID } from "./questions";
import { indeedSignature } from "./signature";

const SECRET = "synthetic indeed apply secret";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

describe.skipIf(!runPipelineIntegration)("applications made on a job site (database)", () => {
  let fx: PipelineFixture;
  const tag = randomUUID().slice(0, 8);
  const email = (name: string) => `${name}-${tag}@example.test`;
  let address = 0;
  const previousEncryptionKey = process.env.AI_ENCRYPTION_KEY;

  beforeAll(async () => {
    // Storing the Indeed secret needs a valid key, whatever the environment has.
    process.env.AI_ENCRYPTION_KEY = "MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=";
    fx = await createPipelineFixture();
    mocks.requirePermission.mockResolvedValue({
      organization: { id: fx.workspaceId },
      user: { id: fx.userId, email: "owner@example.test" },
    });
  });
  afterAll(async () => {
    if (previousEncryptionKey === undefined) delete process.env.AI_ENCRYPTION_KEY;
    else process.env.AI_ENCRYPTION_KEY = previousEncryptionKey;
    await fx?.cleanup();
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.files.clear();
    mocks.requirePermission.mockResolvedValue({
      organization: { id: fx.workspaceId },
      user: { id: fx.userId, email: "owner@example.test" },
    });
    await db.delete(jobBoardSettings).where(eq(jobBoardSettings.workspaceId, fx.workspaceId));
    await legal(false);
  });

  const legal = (legalConfigured: boolean) =>
    db
      .insert(workspaceSettings)
      .values({ organizationId: fx.workspaceId, legalConfigured })
      .onConflictDoUpdate({ target: workspaceSettings.organizationId, set: { legalConfigured } });

  /** An open job with one question; the resume is required, as by default. */
  async function openJob(overrides: Partial<typeof jobs.$inferInsert> = {}) {
    const { jobId } = await fx.addJob();
    await db
      .update(jobs)
      .set({
        applicationConfig: {
          questions: [{ id: "shift", label: "Which shift?", type: "select", required: true, options: ["Morning", "Night"] }],
        },
        // What the Indeed and Talent.com feeds need to list a job.
        description: "<p>Plan replenishment for our stores, work with suppliers and coach a small crew every day.</p>",
        location: "Porto Alegre, RS",
        jobLocationCountry: "BR",
        jobLocationRegion: "RS",
        workplaceType: "onsite",
        ...overrides,
      })
      .where(eq(jobs.id, jobId));
    // Saving a job in the app keeps one row per question; answers hang on those rows.
    await db
      .insert(applicationQuestions)
      .values({ workspaceId: fx.workspaceId, jobId, key: "shift", label: "Which shift?", type: "select", order: 1 });
    return jobId;
  }

  async function turnOn(board: "indeed" | "talentcom") {
    expect(
      await saveJobBoardSettingsAction({ board, enabled: true, contactEmail: "jobs@example.test", companyId: "", accountUrl: "" }),
    ).toEqual({ ok: true });
    expect(
      await saveJobBoardApplyAction({
        board,
        enabled: true,
        clientId: board === "indeed" ? "client-123" : "",
        secret: board === "indeed" ? SECRET : "",
      }),
    ).toEqual({ ok: true });
  }

  /** Each request comes from its own address, so the per-address limit never interferes. */
  function post(board: string, body: string, headers: Record<string, string> = {}) {
    address += 1;
    const request = new Request(`https://careers.example.test/api/job-boards/${board}/apply/${fx.workspaceId}`, {
      method: "POST",
      body,
      headers: { "content-type": "application/json", "x-forwarded-for": `203.0.113.${address}`, ...headers },
    });
    return applyRoute(request, { params: Promise.resolve({ board, workspaceSlug: fx.workspaceId }) });
  }
  const postIndeed = (payload: unknown, secret = SECRET) => {
    const body = JSON.stringify(payload);
    return post("indeed", body, { "x-indeed-signature": indeedSignature(body, secret) });
  };

  const indeedPayload = (jobId: string, applicant: string, extra: Record<string, unknown> = {}) => ({
    id: `apply-${applicant}`,
    appliedOnMillis: Date.now(),
    job: { jobId, jobTitle: "Synthetic", jobCompany: "Fixture" },
    applicant: {
      fullName: "Ada Lovelace",
      firstName: "Ada",
      lastName: "Lovelace",
      email: email(applicant),
      phoneNumber: "5551234567",
      coverletter: "I would like to apply.",
      resume: { file: { fileName: "ada.pdf", contentType: "application/pdf", data: PDF.toString("base64") } },
    },
    screenerQuestionsAndAnswers: {
      schemaVersion: "1.0",
      questionsAndAnswers: [{ question: { id: "shift", type: "select" }, answer: { label: "Night", value: "Night" } }],
    },
    analytics: { ip: "198.51.100.20", userAgent: "ExampleBrowser/1.0" },
    ...extra,
  });

  const stored = (jobId: string) =>
    db
      .select({ application: applications, candidate: candidates })
      .from(applications)
      .innerJoin(candidates, eq(candidates.id, applications.candidateId))
      .where(and(eq(applications.workspaceId, fx.workspaceId), eq(applications.jobId, jobId)));

  it("answers like an unknown address until the site and the option are on", async () => {
    const jobId = await openJob();
    expect((await postIndeed(indeedPayload(jobId, "early"))).status).toBe(404);
    await saveJobBoardSettingsAction({ board: "indeed", enabled: true, contactEmail: "jobs@example.test", companyId: "", accountUrl: "" });
    expect((await postIndeed(indeedPayload(jobId, "early"))).status).toBe(404);
    // A site with no such option never takes applications.
    expect((await post("jooble", "{}")).status).toBe(404);
    expect(await stored(jobId)).toHaveLength(0);
  });

  it("refuses to turn Indeed Apply on without its credentials and never returns the secret", async () => {
    expect(await saveJobBoardApplyAction({ board: "indeed", enabled: true, clientId: "client-123", secret: "" })).toEqual({
      ok: false,
      error: "applyCredentialsRequired",
    });
    await turnOn("indeed");
    const settings = (await getJobBoardSettings(fx.workspaceId)).indeed;
    expect(settings).toMatchObject({ applyEnabled: true, applyClientId: "client-123", applyHasSecret: true });
    expect(JSON.stringify(settings)).not.toContain(SECRET);
    const [row] = await db.select().from(jobBoardSettings).where(eq(jobBoardSettings.workspaceId, fx.workspaceId));
    expect(row?.applySecretCiphertext).toBeTruthy();
    expect(JSON.stringify(row)).not.toContain(SECRET);
    // A blank secret keeps the stored one.
    expect(await saveJobBoardApplyAction({ board: "indeed", enabled: true, clientId: "client-456", secret: "" })).toEqual({ ok: true });
    expect((await getJobBoardSettings(fx.workspaceId)).indeed).toMatchObject({ applyClientId: "client-456", applyHasSecret: true });
  });

  it("stores a signed Indeed application with its resume, answers and consent", async () => {
    await turnOn("indeed");
    const jobId = await openJob();

    const response = await postIndeed(indeedPayload(jobId, "ada"));
    expect(response.status).toBe(200);

    const rows = await stored(jobId);
    expect(rows).toHaveLength(1);
    const { application, candidate } = rows[0]!;
    expect(application).toMatchObject({ source: "indeed", status: "active", coverLetter: "I would like to apply." });
    expect(readApplicationOrigin(application.snapshot).arrival).toBe("site_apply");
    expect(candidate).toMatchObject({ firstName: "Ada", lastName: "Lovelace", email: email("ada"), phone: "5551234567" });

    const answers = await db.select().from(applicationAnswers).where(eq(applicationAnswers.applicationId, application.id));
    expect(answers.map((answer) => [answer.questionLabel, answer.answer])).toEqual([["Which shift?", "Night"]]);

    const [consent] = await db.select().from(consentRecords).where(eq(consentRecords.applicationId, application.id));
    expect(consent).toMatchObject({ granted: true, ipAddress: "198.51.100.20", userAgent: "ExampleBrowser/1.0" });

    const files = await db.select().from(candidateFiles).where(eq(candidateFiles.candidateId, candidate.id));
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ fileName: "ada.pdf", fileType: "application/pdf", fileSize: PDF.byteLength });
    expect(mocks.files.size).toBe(1);
    expect(mocks.sendApplicationReceivedEmails).toHaveBeenCalledTimes(1);
  });

  it("refuses an Indeed application that is not signed with the stored secret", async () => {
    await turnOn("indeed");
    const jobId = await openJob();
    const body = JSON.stringify(indeedPayload(jobId, "mallory"));

    expect((await post("indeed", body)).status).toBe(401);
    expect((await postIndeed(indeedPayload(jobId, "mallory"), "another secret")).status).toBe(401);
    // Signed for another body.
    expect((await post("indeed", body, { "x-indeed-signature": indeedSignature(`${body} `, SECRET) })).status).toBe(401);
    expect(await stored(jobId)).toHaveLength(0);
    expect(mocks.files.size).toBe(0);
  });

  it("answers Indeed with the status it documents for each case", async () => {
    await turnOn("indeed");
    const jobId = await openJob();
    expect((await postIndeed(indeedPayload(jobId, "grace"))).status).toBe(200);
    // The same candidate again: a duplicate, which Indeed must not send again.
    expect((await postIndeed(indeedPayload(jobId, "grace"))).status).toBe(409);
    expect(await stored(jobId)).toHaveLength(1);
    expect(mocks.files.size).toBe(1);

    expect((await postIndeed(indeedPayload(randomUUID(), "nobody"))).status).toBe(404);
    expect((await postIndeed({ job: { jobId }, applicant: { fullName: "No Email" } })).status).toBe(400);
    expect((await post("indeed", "not json", { "x-indeed-signature": indeedSignature("not json", SECRET) })).status).toBe(400);

    const closed = await openJob({ status: "closed" });
    expect((await postIndeed(indeedPayload(closed, "late"))).status).toBe(410);

    // No resume where the job requires one.
    const withoutResume = { fullName: "Bare Applicant", email: email("bare") };
    expect((await postIndeed(indeedPayload(jobId, "bare", { applicant: withoutResume }))).status).toBe(422);
    expect(await stored(jobId)).toHaveLength(1);
  });

  it("keeps the candidate when the file is not a resume TryJobs can store", async () => {
    await turnOn("indeed");
    const jobId = await openJob({ applicationConfig: { resumeRequired: false, questions: [] } });
    const payload = indeedPayload(jobId, "zip");
    payload.applicant.resume.file = {
      fileName: "photos.zip",
      contentType: "application/zip",
      data: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]).toString("base64"),
    };
    expect((await postIndeed(payload)).status).toBe(200);
    const rows = await stored(jobId);
    expect(rows).toHaveLength(1);
    expect(await db.select().from(candidateFiles).where(eq(candidateFiles.candidateId, rows[0]!.candidate.id))).toHaveLength(0);
    expect(mocks.files.size).toBe(0);
  });

  it("asks for consent on the site when the workspace has legal pages", async () => {
    await turnOn("indeed");
    await legal(true);
    const jobId = await openJob();

    expect((await postIndeed(indeedPayload(jobId, "silent"))).status).toBe(422);
    expect(await stored(jobId)).toHaveLength(0);
    expect(mocks.files.size).toBe(0);

    const agreed = indeedPayload(jobId, "agreed");
    agreed.screenerQuestionsAndAnswers.questionsAndAnswers.push({
      question: { id: PRIVACY_QUESTION_ID, type: "select" },
      answer: { label: "I agree", value: "agree" },
    });
    expect((await postIndeed(agreed)).status).toBe(200);
    expect(await stored(jobId)).toHaveLength(1);
  });

  it("stores a Talent.com application and never says an email already applied", async () => {
    await turnOn("talentcom");
    const jobId = await openJob();
    const payload = {
      id: "talent-1",
      applicant: {
        fullName: "Richard Roe",
        phoneNumber: "5555555555",
        email: email("richard"),
        resume: { file: { fileName: "curriculum.pdf", contentType: "application/pdf", data: PDF.toString("base64") } },
      },
      job: { jobCompany: "Fixture", jobId, jobLocation: "RS", jobTitle: "Synthetic" },
      questions: { answers: [{ id: "shift", value: "Morning" }], questions: [] },
      analytics: { ip: "198.51.100.30", useragent: "ExampleBrowser/2.0", device: "mobileapp" },
    };

    expect((await post("talentcom", JSON.stringify(payload))).status).toBe(200);
    const rows = await stored(jobId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.application.source).toBe("talentcom");
    expect(readApplicationOrigin(rows[0]!.application.snapshot).arrival).toBe("site_apply");
    expect(rows[0]!.candidate).toMatchObject({ firstName: "Richard", lastName: "Roe" });
    const answers = await db.select().from(applicationAnswers).where(eq(applicationAnswers.applicationId, rows[0]!.application.id));
    expect(answers.map((answer) => answer.answer)).toEqual(["Morning"]);

    // A second one reads the same as the first and stores nothing new.
    expect((await post("talentcom", JSON.stringify(payload))).status).toBe(200);
    expect(await stored(jobId)).toHaveLength(1);
    expect(mocks.files.size).toBe(1);
  });

  it("serves the form in each site's JSON and puts the addresses in the feed", async () => {
    await turnOn("indeed");
    await turnOn("talentcom");
    const jobId = await openJob();
    const get = async (board: string, id = jobId) => {
      address += 1;
      const response = await questionsRoute(
        new Request(`https://careers.example.test/api/job-boards/${board}/apply/${fx.workspaceId}/questions/${id}`, {
          headers: { "x-forwarded-for": `203.0.113.${address}` },
        }),
        { params: Promise.resolve({ board, workspaceSlug: fx.workspaceId, jobId: id }) },
      );
      return { status: response.status, body: response.status === 200 ? await response.json() : null };
    };

    const indeed = await get("indeed");
    expect(indeed.status).toBe(200);
    expect(indeed.body.schemaVersion).toBe("1.0");
    expect(indeed.body.screenerQuestions.questions.map((question: { id: string; type: string }) => [question.id, question.type])).toEqual([
      [PRIVACY_QUESTION_ID, "information"],
      ["shift", "select"],
    ]);
    const talent = await get("talentcom");
    expect(talent.body.map((question: { id: string }) => question.id)).toEqual([PRIVACY_QUESTION_ID, "shift"]);
    expect((await get("indeed", randomUUID())).status).toBe(404);
    expect((await get("jooble")).status).toBe(404);

    const feed = await loadJobFeed(fx.workspaceId);
    const settings = await getJobBoardSettings(fx.workspaceId);
    const xml = (board: "indeed" | "talentcom") => {
      const definition = getJobBoard(board)!;
      return buildJobFeed(definition.format!, feed!.jobs, {
        ...feed!.context,
        contactEmail: settings[board].contactEmail,
        apply: jobBoardApplyContext(definition, settings[board], fx.workspaceId),
        utmSource: board,
        now: new Date(),
      });
    };
    expect(xml("indeed")).toContain("indeed-apply-apiToken=client-123&");
    expect(xml("indeed")).toContain(encodeURIComponent(`/api/job-boards/indeed/apply/${fx.workspaceId}/questions/${jobId}?v=`));
    expect(xml("talentcom")).toContain(`talent-apply-posturl=${encodeURIComponent("http")}`);

    // Turning the option off takes the data out of the feed and closes the address.
    await saveJobBoardApplyAction({ board: "talentcom", enabled: false, clientId: "", secret: "" });
    const off = await getJobBoardSettings(fx.workspaceId);
    expect(jobBoardApplyContext(getJobBoard("talentcom")!, off.talentcom, fx.workspaceId)).toBeNull();
    expect((await get("talentcom")).status).toBe(404);
  });
});
