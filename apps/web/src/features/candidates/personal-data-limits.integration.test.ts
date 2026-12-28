import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";

import {
  activityEvents,
  applications,
  candidateFiles,
  candidates,
  db,
  documentAssociations,
  documentLegalHolds,
  documentRequests,
  documents,
  emailOutbox,
  mailMessages,
  mailThreads,
  member,
  offers,
  organization,
  signatureEnvelopes,
  user,
  workspaceSettings,
} from "@tryjobs/db";

import { createImageStorageKey, createResumeStorageKey } from "@/lib/storage-validation";
import { createPerson, findMarker, type PersonFixture } from "@/test-support/personal-data-fixture";
import { addTraces, cleanupTraces } from "@/test-support/personal-data-traces";
import { createPipelineFixture, runPipelineIntegration, type PipelineFixture } from "@/test-support/pipeline-fixture";

const storageDelete = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/storage", () => ({ storage: { delete: storageDelete } }));
vi.mock("@/lib/logger", () => {
  const logger = { error: vi.fn((...entry: unknown[]) => console.error(...entry)), warn: vi.fn(), info: vi.fn(), child: () => logger };
  return { createLogger: () => logger, getServerLogger: () => logger };
});

import { permanentlyDeleteCandidate } from "./data";
import {
  anonymizeCandidateForRetention,
  findDueCandidatesForRetention,
  findUnfinishedAnonymizations,
  finishAnonymization,
} from "./retention";

const LONG_AGO = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
const imageUrl = (key: string) => `/api/storage/image?key=${encodeURIComponent(key)}`;

/**
 * Erasing one person must not take what belongs to the company or to someone
 * else, however the rows point at it.
 */
describe.skipIf(!runPipelineIntegration)("limits of erasing a candidate (database)", { timeout: 60_000 }, () => {
  let fx: PipelineFixture;

  beforeAll(async () => {
    fx = await createPipelineFixture();
    await db.insert(workspaceSettings).values({
      organizationId: fx.workspaceId,
      dataRetentionEnabled: true,
      dataRetentionApplicantsMonths: 12,
      dataRetentionTalentPoolMonths: 24,
    });
  });
  beforeEach(() => {
    storageDelete.mockReset().mockResolvedValue(undefined);
  });
  afterAll(() => cleanupTraces(fx));

  async function addCandidate(values: Partial<typeof candidates.$inferInsert> = {}) {
    const [row] = await db
      .insert(candidates)
      .values({
        workspaceId: fx.workspaceId,
        firstName: "Synthetic",
        lastName: "Person",
        email: `${randomUUID()}@example.test`,
        updatedAt: LONG_AGO,
        ...values,
      })
      .returning();
    return row!;
  }
  async function addDocument(values: Partial<typeof documents.$inferInsert> = {}) {
    const [row] = await db
      .insert(documents)
      .values({
        workspaceId: fx.workspaceId, name: "Letter", originalName: "letter.pdf", mimeType: "application/pdf",
        sizeBytes: 1, checksum: randomUUID(), storageKey: `workspaces/${fx.workspaceId}/documents/${randomUUID()}/letter.pdf`,
        ...values,
      })
      .returning({ id: documents.id });
    return row!.id;
  }
  const linkDocument = (documentId: string, targetType: string, targetId: string) =>
    db.insert(documentAssociations).values({ workspaceId: fx.workspaceId, documentId, targetType, targetId });
  const anonymize = (id: string) => anonymizeCandidateForRetention(id, fx.workspaceId, 12);
  async function deleteForGood(id: string) {
    await db.update(candidates).set({ deletedAt: new Date() }).where(eq(candidates.id, id));
    return permanentlyDeleteCandidate(id, "system", fx.workspaceId);
  }
  const deletedFiles = () => storageDelete.mock.calls.map(([key]) => key);

  it("deletes the photo and the resume, and an older resume saved before files had a workspace", async () => {
    const photo = createImageStorageKey(fx.workspaceId, "photo.webp");
    const resume = createResumeStorageKey(fx.workspaceId, "resume.pdf");
    const candidate = await addCandidate({ avatarUrl: imageUrl(photo) });
    await db.insert(candidateFiles).values([
      { fileName: "resume.pdf", fileUrl: `/api/storage/file?key=${encodeURIComponent(resume)}` },
      { fileName: "old.pdf", fileUrl: "/uploads/resumes/0f8fad5b/old.pdf" },
    ].map((file) => ({ ...file, workspaceId: fx.workspaceId, candidateId: candidate.id })));

    expect(await anonymize(candidate.id)).toBe("anonymized");
    expect(deletedFiles().sort()).toEqual([photo, resume, "resumes/0f8fad5b/old.pdf"].sort());
  });

  it("keeps an image the company or another profile shows, whatever address the application sent", async () => {
    const [logo, banner, team, colleague, shared, own] = Array.from({ length: 6 }, () =>
      createImageStorageKey(fx.workspaceId, "image.webp"),
    ) as [string, string, string, string, string, string];
    await db.update(organization).set({ logo: imageUrl(logo) }).where(eq(organization.id, fx.workspaceId));
    await db
      .update(workspaceSettings)
      .set({ heroImageUrl: `/uploads/${banner}` })
      .where(eq(workspaceSettings.organizationId, fx.workspaceId));
    const { jobId } = await fx.addJob();
    await db.execute(
      `update jobs set office_photos = '${JSON.stringify([{ url: imageUrl(team) }])}'::jsonb where id = '${jobId}'`,
    );
    await db.update(user).set({ image: imageUrl(colleague) }).where(eq(user.id, fx.userId));
    await addCandidate({ avatarUrl: imageUrl(shared) });

    const candidate = await addCandidate({ avatarUrl: imageUrl(own) });
    for (const key of [logo, banner, team, colleague, shared, own]) {
      await db.insert(applications).values({
        workspaceId: fx.workspaceId,
        candidateId: candidate.id,
        jobId: (await fx.addJob()).jobId,
        currentStageId: fx.stages.applied!.id,
        status: "rejected",
        snapshot: { photoUrl: `https://ats.example.test${imageUrl(key)}` },
      });
    }

    expect(await deleteForGood(candidate.id)).toMatchObject({ ok: true });
    expect(deletedFiles()).toEqual([own]);
  });

  it("does not touch the emails of a newer profile with the same address", async () => {
    const email = `${randomUUID()}@example.test`;
    const old = await addCandidate({ email, deletedAt: new Date() });
    const current = await addCandidate({ email });
    const queued = (candidateId: string | null) => ({
      workspaceId: fx.workspaceId,
      kind: "interview.scheduled",
      dedupeKey: randomUUID(),
      payload: { candidateEmail: email, candidateId },
    });
    await db.insert(emailOutbox).values([queued(old.id), queued(current.id), queued(null)]);

    expect(await deleteForGood(old.id)).toMatchObject({ ok: true });

    const left = await db.select({ payload: emailOutbox.payload }).from(emailOutbox).where(eq(emailOutbox.workspaceId, fx.workspaceId));
    expect(left.map((row) => (row.payload as { candidateId: string | null }).candidateId).sort()).toEqual([current.id, null].sort());
  });

  async function addThread(values: Partial<typeof mailThreads.$inferInsert>) {
    const [thread] = await db
      .insert(mailThreads)
      .values({ workspaceId: fx.workspaceId, subject: "Hello", normalizedSubject: "hello", source: "provider", ...values })
      .returning({ id: mailThreads.id });
    return thread!.id;
  }
  const addMessage = (threadId: string, candidateId: string | null) =>
    db.insert(mailMessages).values({
      workspaceId: fx.workspaceId, threadId, candidateId, direction: "inbound",
      fromEmail: "someone@example.test", subject: "Hello", textBody: "Synthetic",
    });
  const threadsLeft = async (ids: string[]) =>
    (await db.select({ id: mailThreads.id }).from(mailThreads).where(inArray(mailThreads.id, ids))).map((row) => row.id);

  it("takes the inbox conversations nobody linked only when the person is deleted", async () => {
    const anonymized = await addCandidate();
    const deleted = await addCandidate();
    const first = await addThread({ participantEmail: anonymized.email });
    const second = await addThread({ participantEmail: deleted.email.toUpperCase() });

    expect(await anonymize(anonymized.id)).toBe("anonymized");
    expect(await deleteForGood(deleted.id)).toMatchObject({ ok: true });
    expect(await threadsLeft([first, second])).toEqual([first]);
  });

  it("leaves the conversations of a colleague who also applied", async () => {
    const [colleague] = await db.select({ email: user.email }).from(user).where(eq(user.id, fx.userId));
    await db.insert(member).values({
      id: randomUUID(), organizationId: fx.workspaceId, userId: fx.userId, role: "admin", createdAt: new Date(),
    });
    const candidate = await addCandidate({ email: colleague!.email });
    const thread = await addThread({ participantEmail: colleague!.email });
    expect(await deleteForGood(candidate.id)).toMatchObject({ ok: true });
    expect(await threadsLeft([thread])).toEqual([thread]);
  });

  it("takes only the person's message out of someone else's conversation", async () => {
    const candidate = await addCandidate();
    const other = await addCandidate();
    const thread = await addThread({ candidateId: other.id });
    await addMessage(thread, other.id);
    await addMessage(thread, candidate.id);

    expect(await anonymize(candidate.id)).toBe("anonymized");
    const left = await db.select({ candidateId: mailMessages.candidateId }).from(mailMessages).where(eq(mailMessages.threadId, thread));
    expect(left).toEqual([{ candidateId: other.id }]);
  });

  it.each(["sent", "completed"])(
    "deletes someone with a %s signature request made inside TryJobs, which no provider has to cancel",
    async (status) => {
      const candidate = await addCandidate();
      const [envelope] = await db
        .insert(signatureEnvelopes)
        .values({ workspaceId: fx.workspaceId, provider: "native", providerEnvelopeId: randomUUID(), status })
        .returning({ id: signatureEnvelopes.id });
      const document = await addDocument({ signatureProvider: "native", signatureEnvelopeRefId: envelope!.id });
      await linkDocument(document, "candidate", candidate.id);

      expect(await deleteForGood(candidate.id)).toMatchObject({ ok: true });
      expect(await db.$count(documents, eq(documents.id, document))).toBe(0);
    },
  );

  it.each(["candidate", "application", "offer letter", "document request"])(
    "leaves someone out while a document of their %s is on legal hold, and only until it is released",
    async (kind) => {
      const candidate = await addCandidate();
      const [application] = await db
        .insert(applications)
        .values({
          workspaceId: fx.workspaceId, candidateId: candidate.id, jobId: fx.jobId,
          currentStageId: fx.stages.applied!.id, status: "rejected", updatedAt: LONG_AGO,
        })
        .returning({ id: applications.id });
      const document = await addDocument();
      if (kind === "candidate") await linkDocument(document, "candidate", candidate.id);
      if (kind === "application") await linkDocument(document, "application", application!.id);
      if (kind === "offer letter") {
        const [offer] = await db
          .insert(offers)
          .values({
            workspaceId: fx.workspaceId, applicationId: application!.id, candidateId: candidate.id,
            jobId: fx.jobId, title: "Offer", createdById: fx.userId, status: "declined",
          })
          .returning({ id: offers.id });
        await linkDocument(document, "offer_letter", offer!.id);
      }
      if (kind === "document request") {
        await db.insert(documentRequests).values({
          workspaceId: fx.workspaceId, applicationId: application!.id, candidateId: candidate.id,
          title: "Letter", documentId: document,
        });
      }
      const isDue = async () => (await findDueCandidatesForRetention(5_000)).some((row) => row.id === candidate.id);
      expect(await isDue()).toBe(true);

      const [hold] = await db
        .insert(documentLegalHolds)
        .values({ workspaceId: fx.workspaceId, documentId: document, reason: "Audit", placedById: fx.userId })
        .returning({ id: documentLegalHolds.id });
      expect(await isDue()).toBe(false);
      expect(await anonymize(candidate.id)).toBe("skipped_legal_hold");
      expect(storageDelete).not.toHaveBeenCalled();

      await db
        .update(documentLegalHolds)
        .set({ releasedAt: new Date(), releasedById: fx.userId, releaseReason: "Audit closed" })
        .where(eq(documentLegalHolds.id, hold!.id));
      expect(await isDue()).toBe(true);
      expect(await anonymize(candidate.id)).toBe("anonymized");
      expect(await db.$count(documents, eq(documents.id, document))).toBe(0);
    },
  );

  describe("someone anonymized by an earlier version", () => {
    const anonymizedAt = new Date("2026-03-01T12:00:00.000Z");
    const eventsOf = (person: PersonFixture) =>
      db
        .select({ metadata: activityEvents.metadata })
        .from(activityEvents)
        .where(and(eq(activityEvents.entityId, person.candidateId), eq(activityEvents.type, "candidate.anonymized")));

    async function anonymizedBefore() {
      const people = { ...fx, stageId: fx.stages.applied!.id };
      const person = await createPerson(people);
      await addTraces(person, people);
      await db
        .update(candidates)
        .set({
          firstName: "Candidato", lastName: "anonimizado", email: `redacted+${person.candidateId}@anonymized.invalid`,
          phone: null, address: null, location: null, linkedinUrl: null, githubUrl: null, websiteUrl: null, avatarUrl: null,
          headline: null, summary: null, skills: [], educationEntries: [], experienceEntries: [], customFields: {},
          anonymizedAt, updatedAt: anonymizedAt,
        })
        .where(eq(candidates.id, person.candidateId));
      return person;
    }
    const isUnfinished = async (person: PersonFixture) =>
      (await findUnfinishedAnonymizations(5_000)).some((row) => row.id === person.candidateId);

    it("is finished once, even where automatic retention was switched off since", async () => {
      const person = await anonymizedBefore();
      await db.insert(activityEvents).values({
        workspaceId: fx.workspaceId, entityType: "candidate", entityId: person.candidateId, type: "candidate.anonymized",
        metadata: { reason: "data_retention", thresholdMonths: 12, documentsDeleted: 1 },
      });
      const settings = eq(workspaceSettings.organizationId, fx.workspaceId);
      await db.update(workspaceSettings).set({ dataRetentionEnabled: false }).where(settings);
      expect(await isUnfinished(person)).toBe(true);
      await db.update(workspaceSettings).set({ dataRetentionEnabled: true }).where(settings);

      expect(await finishAnonymization(person.candidateId, fx.workspaceId)).toBe("anonymized");

      const left = Object.keys(await findMarker(person.marker));
      expect(left.filter((column) => !/^(signature_|email_suppressions\.|dsar_requests\.requested_by)/.test(column))).toEqual([]);
      expect(await isUnfinished(person)).toBe(false);
      const [row] = await db.select().from(candidates).where(eq(candidates.id, person.candidateId));
      expect(row).toMatchObject({ anonymizedAt, updatedAt: anonymizedAt, experienceYears: null, timezone: null });
      expect(await eventsOf(person)).toEqual([
        { metadata: { reason: "data_retention", thresholdMonths: 12, documentsDeleted: 1, version: 2 } },
      ]);
    });

    it("gets the missing history event", async () => {
      const person = await anonymizedBefore();
      expect(await finishAnonymization(person.candidateId, fx.workspaceId)).toBe("anonymized");
      expect(await eventsOf(person)).toEqual([{ metadata: { reason: "data_retention", version: 2 } }]);
    });

    it("is not someone anonymized by this version, nor someone who was never anonymized", async () => {
      const candidate = await addCandidate();
      expect(await finishAnonymization(candidate.id, fx.workspaceId)).toBe("failed");
      expect(await anonymize(candidate.id)).toBe("anonymized");
      expect((await findUnfinishedAnonymizations(5_000)).map((row) => row.id)).not.toContain(candidate.id);
      expect(await anonymize(candidate.id)).toBe("failed");
    });
  });
});
