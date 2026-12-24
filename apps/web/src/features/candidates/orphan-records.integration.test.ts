import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";

import {
  activityEvents,
  aiActionReceipts,
  candidates,
  db,
  documentAssociations,
  documentLegalHolds,
  documents,
  emailOutbox,
  offers,
  signatureArtifacts,
  signatureEnvelopes,
  signatureEvidenceEvents,
  signatureRecipients,
  workflowRuns,
} from "@tryjobs/db";

import { purgeExpiredAgentReceipts } from "@/lib/ai/agent/action-receipts";
import { allTables, createPerson, findMarker, type PersonFixture } from "@/test-support/personal-data-fixture";
import { addTraces, cleanupTraces } from "@/test-support/personal-data-traces";
import { createPipelineFixture, runPipelineIntegration, type PipelineFixture } from "@/test-support/pipeline-fixture";

const storageDelete = vi.hoisted(() => vi.fn());
vi.mock("@/lib/storage", () => ({ storage: { delete: storageDelete } }));
vi.mock("@/lib/logger", () => {
  const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), child: () => logger };
  return { createLogger: () => logger, getServerLogger: () => logger };
});

import { deleteIntegrationCopies } from "./integration-copies";
import { purgeOrphanDocuments, purgeOrphanSignatureRequests } from "./orphan-records";

const LIMIT = 5_000;
const TWO_DAYS_AGO = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

describe.skipIf(!runPipelineIntegration)("what is left of people who no longer exist (database)", { timeout: 60_000 }, () => {
  let fx: PipelineFixture;

  beforeAll(async () => {
    fx = await createPipelineFixture();
  });
  beforeEach(() => {
    storageDelete.mockReset().mockResolvedValue(undefined);
  });
  afterAll(() => cleanupTraces(fx));

  async function addPerson() {
    const input = { ...fx, stageId: fx.stages.applied!.id };
    const person = await createPerson(input);
    return { ...person, traces: await addTraces(person, input) };
  }

  /** What the permanent deletion removed before migration 0187. */
  async function deleteAsBefore({ candidateId, applicationId }: PersonFixture) {
    const ids = `${candidateId}|${applicationId}`;
    await db.transaction((tx) =>
      deleteIntegrationCopies(tx, { workspaceId: fx.workspaceId, candidateIds: [candidateId], applicationIds: [applicationId] }),
    );
    for (const statement of [
      sql`delete from activity_events where entity_id in (${candidateId}, ${applicationId})`,
      sql`delete from tasks where candidate_id = ${candidateId}`,
      sql`delete from notifications where metadata::text ~ ${ids}`,
      sql`delete from email_outbox where payload::text ~ ${ids}`,
      sql`delete from mail_unification_migrations where candidate_message_id in (select id from candidate_messages where candidate_id = ${candidateId})`,
      sql`delete from mail_idempotency_keys where candidate_id = ${candidateId}`,
      sql`delete from mail_threads where candidate_id = ${candidateId}`,
      sql`delete from ai_conversations where id in (select conversation_id from ai_conversation_candidates where candidate_id = ${candidateId})`,
      sql`delete from candidate_portal_magic_links where lower(email) = (select lower(email) from candidates where id = ${candidateId})`,
      // Someone with a legal hold in their past could not be deleted at all.
      sql`delete from document_legal_holds where workspace_id = ${fx.workspaceId}`,
      sql`delete from documents where id in (
        select document_id from document_associations
        where target_type in ('candidate', 'application') and target_id in (${candidateId}, ${applicationId})
      )`,
      sql`delete from saved_signatures where owner_type = 'candidate' and owner_id = ${candidateId}`,
      sql`delete from candidates where id = ${candidateId}`,
    ]) {
      await db.execute(statement);
    }
  }

  it("migration 0187 removes what an earlier deletion left, and nothing of anyone else", async () => {
    const person = await addPerson();
    const other = await addPerson();
    await deleteAsBefore(person);

    const directory = path.resolve(__dirname, "../../../../../packages/db/migrations");
    const migration = readFileSync(
      path.join(directory, readdirSync(directory).find((file) => file.startsWith("0187_"))!),
      "utf8",
    );
    const known = await allTables();
    const named = [...new Set([...migration.matchAll(/"(\w+)"/g)].map((match) => match[1]!))].filter((name) => known.includes(name));

    const { found, left, emails, history, stubs, runs, others } = await db.transaction(async (tx) => {
      // It cleans the whole database, which other tests are using. Temporary
      // tables with the same names come first, so it runs on copies.
      for (const table of named) {
        await tx.execute(sql`create temporary table ${sql.identifier(table)} on commit drop as select * from public.${sql.identifier(table)}`);
      }
      const found = await findMarker(person.marker, tx);
      const before = await findMarker(other.marker, tx);
      const statements = migration.split("--> statement-breakpoint");
      // Twice, because it must be safe to run again.
      for (const statement of [...statements, ...statements]) await tx.execute(sql.raw(statement));
      return {
        found: Object.keys(found),
        left: Object.keys(await findMarker(person.marker, tx)),
        emails: await tx
          .select({ kind: emailOutbox.kind })
          .from(emailOutbox)
          .where(sql`${emailOutbox.payload}::text like ${`%${person.marker}%`}`)
          .orderBy(emailOutbox.kind),
        history: await tx
          .select({ type: activityEvents.type })
          .from(activityEvents)
          .where(sql`${activityEvents.metadata}::text like ${`%${person.marker}%`}`)
          .orderBy(activityEvents.type),
        stubs: await tx
          .select({ id: candidates.id })
          .from(candidates)
          .where(inArray(candidates.id, [person.traces.mergedId, other.traces.mergedId])),
        runs: await tx
          .select({ id: workflowRuns.id, status: workflowRuns.status, logicalStatus: workflowRuns.logicalStatus })
          .from(workflowRuns)
          .where(inArray(workflowRuns.id, [person, other].flatMap(({ traces }) => [traces.legacyRunId, traces.graphRunId]))),
        others: { before, after: await findMarker(other.marker, tx) },
      };
    });

    const tables = (columns: string[]) => [...new Set(columns.map((column) => column.split(".")[0]!))].sort();
    expect(tables(found)).toEqual(expect.arrayContaining(["member_briefs", "notifications", "workflow_runs"]));
    expect(tables(left).filter((table) => !/^(native_)?signature_/.test(table))).toEqual([
      "activity_events",
      // Expire on their own.
      "ai_action_receipts", "automation_ai_jobs",
      // The scheduled job takes the offer letters, with their files.
      "documents",
      // Kept on purpose, see `personal-data.integration.test.ts`.
      "dsar_requests",
      "email_outbox", "email_suppressions",
    ]);
    // A document someone deleted by hand: nothing used to say whose it was.
    expect(history.map((row) => row.type)).toEqual(["document.deleted", "document.uploaded"]);
    expect(emails.map((row) => row.kind)).toEqual([
      // Its automation was deleted too: nothing says who it was about.
      "automation.email",
      // Go with their signature request.
      "native.signature.invitation", "native.signature.notice", "native.signature.otp",
    ]);
    expect(stubs.map((row) => row.id)).toEqual([other.traces.mergedId]);
    // An automation still in progress stops: nobody is left to act on.
    expect(Object.fromEntries(runs.map((run) => [run.id, [run.status, run.logicalStatus]]))).toEqual({
      [person.traces.legacyRunId]: ["cancelled", null],
      [person.traces.graphRunId]: ["cancelled", "cancelled"],
      [other.traces.legacyRunId]: ["running", null],
      [other.traces.graphRunId]: ["running", "waiting"],
    });
    // Everyone's daily brief is written again on their next visit.
    delete others.before["member_briefs.summary_text"];
    expect(others.after).toEqual(others.before);
  });

  it("the scheduled job removes the documents and signature requests an earlier deletion left", async () => {
    const person = await addPerson();
    await deleteAsBefore(person);
    const [letter] = await db.select().from(documents).where(eq(documents.name, person.marker));
    await db.insert(activityEvents).values({
      workspaceId: fx.workspaceId, entityType: "document", entityId: letter!.id, type: "document.uploaded",
      metadata: { title: person.marker },
    });
    const about = async () => Object.keys(await findMarker(person.marker)).filter((column) => /^(documents|signature_artifacts)\./.test(column));

    await purgeOrphanDocuments(LIMIT);
    await purgeOrphanSignatureRequests(LIMIT);
    expect(await about(), "records of the last day may still be being created").not.toEqual([]);

    await db.update(documents).set({ createdAt: TWO_DAYS_AGO }).where(eq(documents.workspaceId, fx.workspaceId));
    await db.update(signatureEnvelopes).set({ createdAt: TWO_DAYS_AGO }).where(eq(signatureEnvelopes.workspaceId, fx.workspaceId));
    storageDelete.mockRejectedValue(new Error("Storage is down"));
    await purgeOrphanDocuments(LIMIT);
    await purgeOrphanSignatureRequests(LIMIT);
    expect(await about(), "rows whose files could not be deleted stay for the next run").not.toEqual([]);

    storageDelete.mockReset().mockResolvedValue(undefined);
    await purgeOrphanDocuments(LIMIT);
    await purgeOrphanSignatureRequests(LIMIT);
    expect(storageDelete.mock.calls.filter(([key]) => String(key).includes(person.marker)).length).toBeGreaterThan(3);
    expect(await about()).toEqual(["signature_artifacts.checksum", "signature_artifacts.metadata", "signature_artifacts.mime_type", "signature_artifacts.storage_key"]);
    // Only the request with evidence of a signature is left, until it expires.
    const { pending, signed, docuseal } = person.traces.envelopes;
    expect(
      await db.select({ id: signatureEnvelopes.id }).from(signatureEnvelopes).where(inArray(signatureEnvelopes.id, [pending, signed, docuseal])),
    ).toEqual([{ id: signed }]);
    expect(await db.$count(activityEvents, eq(activityEvents.entityId, letter!.id))).toBe(0);
  });

  async function addDocument(targets: Array<{ targetType: string; targetId: string | null }>, createdAt = TWO_DAYS_AGO) {
    const [row] = await db
      .insert(documents)
      .values({
        workspaceId: fx.workspaceId, name: "File", originalName: "file.pdf", mimeType: "application/pdf", sizeBytes: 1,
        checksum: randomUUID(), storageKey: `workspaces/${fx.workspaceId}/documents/${randomUUID()}/file.pdf`, createdAt,
      })
      .returning({ id: documents.id });
    for (const target of targets) {
      await db.insert(documentAssociations).values({ workspaceId: fx.workspaceId, documentId: row!.id, ...target });
    }
    return row!.id;
  }
  const documentExists = async (id: string) => (await db.$count(documents, eq(documents.id, id))) === 1;

  it("leaves every document that still belongs to something", async () => {
    const { candidateId, applicationId } = await fx.addApplication({ stageId: fx.stages.applied!.id });
    const { offerId } = await fx.addAcceptedOffer(applicationId);
    const gone = () => ({ targetType: "candidate", targetId: randomUUID() });
    const kept = {
      "of a candidate": await addDocument([{ targetType: "candidate", targetId: candidateId }]),
      "of an application": await addDocument([{ targetType: "application", targetId: applicationId }]),
      "of an offer": await addDocument([{ targetType: "offer_letter", targetId: offerId }]),
      "of the company": await addDocument([{ targetType: "workspace", targetId: null }]),
      "of a job": await addDocument([{ targetType: "job", targetId: fx.jobId }]),
      "also of someone who exists": await addDocument([gone(), { targetType: "candidate", targetId: candidateId }]),
      "also of the company": await addDocument([gone(), { targetType: "workspace", targetId: null }]),
      "of nothing at all": await addDocument([]),
      "too recent": await addDocument([gone()], new Date()),
      "on legal hold": await addDocument([gone()]),
    };
    await db.insert(documentLegalHolds).values({
      workspaceId: fx.workspaceId, documentId: kept["on legal hold"], reason: "Audit", placedById: fx.userId,
    });
    const orphan = await addDocument([gone(), { targetType: "offer_letter_superseded", targetId: randomUUID() }]);
    const released = await addDocument([gone()]);
    await db.insert(documentLegalHolds).values({
      workspaceId: fx.workspaceId, documentId: released, reason: "Audit", placedById: fx.userId, releasedAt: new Date(),
    });

    await purgeOrphanDocuments(LIMIT);

    expect(await documentExists(orphan)).toBe(false);
    expect(await documentExists(released)).toBe(false);
    for (const [why, id] of Object.entries(kept)) expect(await documentExists(id), why).toBe(true);
    await db.delete(documentLegalHolds).where(eq(documentLegalHolds.workspaceId, fx.workspaceId));
  });

  it("leaves every signature request a document, an offer or evidence still needs", async () => {
    const { applicationId } = await fx.addApplication({ stageId: fx.stages.applied!.id });
    const { offerId } = await fx.addAcceptedOffer(applicationId);
    const addRequest = async (values: Partial<typeof signatureEnvelopes.$inferInsert> = {}) => {
      const [row] = await db
        .insert(signatureEnvelopes)
        .values({
          workspaceId: fx.workspaceId, provider: "docuseal", providerEnvelopeId: randomUUID(), status: "completed",
          createdAt: TWO_DAYS_AGO, ...values,
        })
        .returning();
      return row!;
    };
    const live = await addDocument([{ targetType: "workspace", targetId: null }]);
    const referenced = await addRequest();
    const older = await addRequest();
    const offered = await addRequest();
    await db.update(documents).set({ signatureEnvelopeRefId: referenced.id }).where(eq(documents.id, live));
    const legacy = await addDocument([{ targetType: "workspace", targetId: null }]);
    await db.update(documents).set({ signatureEnvelopeId: older.providerEnvelopeId }).where(eq(documents.id, legacy));
    await db.update(offers).set({ esignSubmissionId: offered.providerEnvelopeId }).where(eq(offers.id, offerId));
    const signed = await addRequest({ provider: "native" });
    const [recipient] = await db
      .insert(signatureRecipients)
      .values({
        workspaceId: fx.workspaceId, envelopeId: signed.id, providerRecipientId: randomUUID(),
        email: "signer@example.test", name: "Signer",
      })
      .returning({ id: signatureRecipients.id });
    await db.insert(signatureEvidenceEvents).values({
      workspaceId: fx.workspaceId, envelopeId: signed.id, recipientId: recipient!.id,
      eventType: "signed", payload: {}, currentHash: randomUUID(),
    });
    const kept = {
      "of a document": await addRequest({ documentId: live }),
      "of an offer": await addRequest({ offerId }),
      "named by a document": referenced,
      "named by a document from before the reference existed": older,
      "named by an offer from before the reference existed": offered,
      "with evidence of a signature": signed,
      "too recent": await addRequest({ createdAt: new Date() }),
    };
    // A DocuSeal request replaced when the document was sent again.
    const orphan = await addRequest();
    const certificate = `workspaces/${fx.workspaceId}/signatures/${randomUUID()}/certificate.pdf`;
    await db.insert(signatureArtifacts).values({
      workspaceId: fx.workspaceId, envelopeId: orphan.id, kind: "certificate",
      mimeType: "application/pdf", sizeBytes: 1, checksum: "x", storageKey: certificate,
    });
    const [invitation, unrelated] = await db
      .insert(emailOutbox)
      .values([orphan.id, signed.id].map((id) => ({
        workspaceId: fx.workspaceId, kind: "native.signature.invitation", payload: { recipientName: "Signer" },
        dedupeKey: `native-signature:${id}:${randomUUID()}`,
      })))
      .returning({ id: emailOutbox.id });

    await purgeOrphanSignatureRequests(LIMIT);

    const exists = async (id: string) => (await db.$count(signatureEnvelopes, eq(signatureEnvelopes.id, id))) === 1;
    expect(await exists(orphan.id)).toBe(false);
    for (const [why, { id }] of Object.entries(kept)) expect(await exists(id), why).toBe(true);
    expect(storageDelete).toHaveBeenCalledWith(certificate);
    expect(await db.$count(emailOutbox, eq(emailOutbox.id, invitation!.id))).toBe(0);
    expect(await db.$count(emailOutbox, eq(emailOutbox.id, unrelated!.id))).toBe(1);
  });

  it("forgets what the assistant answered once nobody can repeat or undo it", async () => {
    const receipt = (expiresAt: Date) => ({
      workspaceId: fx.workspaceId, userId: fx.userId, actionId: randomUUID(), toolName: "addCandidateNote",
      requestHash: "hash", status: "completed", result: { data: { name: "Synthetic Person" } }, expiresAt,
    });
    const [expired, current] = await db
      .insert(aiActionReceipts)
      .values([receipt(TWO_DAYS_AGO), receipt(new Date(Date.now() + 60_000))])
      .returning({ id: aiActionReceipts.id });
    expect(await purgeExpiredAgentReceipts(2_000)).toBeGreaterThan(0);
    expect(await db.$count(aiActionReceipts, eq(aiActionReceipts.id, expired!.id))).toBe(0);
    expect(await db.$count(aiActionReceipts, eq(aiActionReceipts.id, current!.id))).toBe(1);
    expect(await db.$count(candidates, eq(candidates.workspaceId, fx.workspaceId))).toBeGreaterThan(0);
  });
});
