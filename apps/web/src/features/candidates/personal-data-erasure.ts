import "server-only";

import { and, eq, inArray, isNotNull, lt, ne, notInArray, or, sql, type AnyColumn, type SQL } from "drizzle-orm";

import {
  activityEvents,
  aiActionReceipts,
  automationAiJobs,
  automationAiProposals,
  candidateMessages,
  candidatePortalMagicLinks,
  type db,
  documentLegalHolds,
  documents,
  emailOutbox,
  mailIdempotencyKeys,
  mailMessages,
  mailThreads,
  mailUnificationMigrations,
  memberBriefs,
  notifications,
  savedSignatures,
  signatureArtifacts,
  signatureEnvelopes,
  signatureRecipients,
  tasks,
  workflowActionEffects,
  workflowNodeAttempts,
  workflowNodeExecutions,
  workflowRunSteps,
  workflowRuns,
} from "@tryjobs/db";

import { deleteSelfIdentification } from "@/features/compliance/self-id-store";

import { deleteIntegrationCopies, mentions } from "./integration-copies";
import { isOneOf, unique, type PersonalData } from "./personal-data";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Matches any UUID inside a dashboard link. */
const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** True when one of the values directly inside the JSON object is one of the ids. */
const holdsOneOf = (column: AnyColumn, ids: string[]): SQL => sql`case
  when jsonb_typeof(${column}) = 'object' then exists (
    select 1 from jsonb_each_text(${column}) as entry where ${isOneOf(sql`entry.value`, ids)}
  ) else false end`;

/** True when one of the objects directly inside the JSON object has one of the ids. */
const describesOneOf = (column: AnyColumn, ids: string[]): SQL => sql`case
  when jsonb_typeof(${column}) = 'object' then exists (
    select 1 from jsonb_each(${column}) as entry where ${isOneOf(sql`entry.value->>'id'`, ids)}
  ) else false end`;

/**
 * Erase what would outlive the candidate row, together with the messages,
 * documents, tasks and signature requests that belong to the person. Rows that
 * hang from the candidate or an application by a cascading foreign key are left
 * to the caller. Call it while the candidate's notes still exist.
 */
export async function deletePersonalData(tx: Transaction, person: PersonalData): Promise<void> {
  const { workspaceId, candidateIds, applicationIds } = person;
  /** Ids that name the person anywhere in a stored payload. */
  const subjectIds = [...candidateIds, ...applicationIds];
  const taskIds = person.tasks.map((task) => task.id);
  const relatedIds = [
    ...subjectIds,
    ...person.interviewIds,
    ...person.offerIds,
    ...taskIds,
    ...person.documentIds,
    ...person.requestIds,
    ...person.threadIds,
    ...person.messageIds,
    ...person.envelopes.map((envelope) => envelope.id),
  ];

  // The foreign key would also cascade: erasing answers about gender or
  // disability never depends on a constraint staying in place.
  for (const candidateId of candidateIds) {
    await deleteSelfIdentification({ workspaceId, candidateId }, tx);
  }
  await deleteIntegrationCopies(tx, { workspaceId, candidateIds, applicationIds });

  const runIds = await clearAutomationRuns(tx, { workspaceId, subjectIds, relatedIds });
  // Emails an automation sent are keyed by its run.
  const emailIds = await deleteQueuedEmails(tx, { person, subjectIds, relatedIds: [...relatedIds, ...runIds] });
  await deleteNotifications(tx, { person, subjectIds, relatedIds: [...relatedIds, ...runIds, ...emailIds] });

  await clearAssistantCopies(tx, { workspaceId, subjectIds, relatedIds });
  await tx.delete(activityEvents).where(
    and(
      eq(activityEvents.workspaceId, workspaceId),
      or(
        and(eq(activityEvents.entityType, "document"), isOneOf(activityEvents.entityId, person.documentIds)),
        and(eq(activityEvents.entityType, "task"), isOneOf(activityEvents.entityId, taskIds)),
        // Someone else's profile that lists this person as a possible duplicate.
        and(
          eq(activityEvents.type, "candidate.duplicate_detected"),
          notInArray(activityEvents.entityId, candidateIds),
          mentions(activityEvents.metadata, candidateIds),
        ),
      ),
    ),
  );

  await deleteMail(tx, person);
  await tx.delete(tasks).where(and(eq(tasks.workspaceId, workspaceId), isOneOf(tasks.id, taskIds)));
  await deleteSignatures(tx, person);
  // The record of a hold already released would keep its document. An active
  // one still does, and undoes the whole erasure.
  await tx
    .delete(documentLegalHolds)
    .where(
      and(
        eq(documentLegalHolds.workspaceId, workspaceId),
        isOneOf(documentLegalHolds.documentId, person.documentIds),
        isNotNull(documentLegalHolds.releasedAt),
      ),
    );
  await tx
    .delete(documents)
    .where(and(eq(documents.workspaceId, workspaceId), isOneOf(documents.id, person.documentIds)));
}

/** What the assistant kept from its work with the person. */
async function clearAssistantCopies(
  tx: Transaction,
  input: { workspaceId: string; subjectIds: string[]; relatedIds: string[] },
): Promise<void> {
  const { workspaceId, subjectIds } = input;
  await tx
    .delete(aiActionReceipts)
    .where(and(eq(aiActionReceipts.workspaceId, workspaceId), mentions(aiActionReceipts.result, subjectIds)));
  // The text of a member's daily brief. It is written again on their next visit.
  await tx
    .update(memberBriefs)
    .set({ summaryText: null, summaryFactsHash: null, summaryGeneratedAt: null })
    .where(and(eq(memberBriefs.workspaceId, workspaceId), mentions(memberBriefs.summaryText, input.relatedIds)));
  // An automation tried out with the person as the example. Its verdict stays,
  // because publishing the automation depends on it.
  await tx
    .delete(automationAiJobs)
    .where(and(eq(automationAiJobs.workspaceId, workspaceId), mentions(automationAiJobs, subjectIds)));
  await tx
    .update(automationAiProposals)
    .set({
      simulation: sql`${automationAiProposals.simulation} || '{"scenarios": [], "triggerContext": {}, "conditionContext": null}'::jsonb`,
    })
    .where(and(eq(automationAiProposals.workspaceId, workspaceId), mentions(automationAiProposals.simulation, subjectIds)));
}

/**
 * Runs stay, because they are the record of what an automation did (erasing a
 * candidate can itself be a step). What they stored about the person goes, and
 * one still in progress is stopped: its next step has nobody to act on.
 */
async function clearAutomationRuns(
  tx: Transaction,
  input: { workspaceId: string; subjectIds: string[]; relatedIds: string[] },
): Promise<string[]> {
  const { workspaceId } = input;
  const runs = await tx
    .select({ id: workflowRuns.id })
    .from(workflowRuns)
    .where(
      and(
        eq(workflowRuns.workspaceId, workspaceId),
        or(
          mentions(workflowRuns.triggerPayload, input.subjectIds),
          describesOneOf(workflowRuns.triggerPayload, input.relatedIds),
        ),
      ),
    );
  const runIds = runs.map((run) => run.id);
  if (runIds.length === 0) return [];

  const now = new Date();
  await tx
    .update(workflowRuns)
    .set({
      status: "cancelled",
      logicalStatus: sql`case when ${workflowRuns.engineVersion} = 2 then 'cancelled' else ${workflowRuns.logicalStatus} end`,
      cancelRequestedAt: now,
      cancelledAt: now,
      finishedAt: now,
      lockedAt: null,
      lockedBy: null,
      leaseUntil: null,
      heartbeatAt: null,
    })
    .where(and(isOneOf(workflowRuns.id, runIds), eq(workflowRuns.status, "running")));
  await tx
    .update(workflowRuns)
    .set({
      // JSON null: a replay then answers that the run has no data to start from.
      triggerPayload: sql`'null'::jsonb`,
      contextSnapshot: null,
      conditionResult: null,
      error: codeOnly(workflowRuns.error),
    })
    .where(isOneOf(workflowRuns.id, runIds));
  await tx
    .update(workflowRunSteps)
    .set({ actionInput: {}, result: null })
    .where(isOneOf(workflowRunSteps.runId, runIds));
  await tx
    .update(workflowActionEffects)
    .set({ result: null, error: codeOnly(workflowActionEffects.error) })
    .where(isOneOf(workflowActionEffects.runId, runIds));
  await tx.update(workflowNodeAttempts).set({ errorDetails: null }).where(
    inArray(
      workflowNodeAttempts.executionId,
      tx
        .select({ id: workflowNodeExecutions.id })
        .from(workflowNodeExecutions)
        .where(isOneOf(workflowNodeExecutions.runId, runIds)),
    ),
  );
  await tx
    .update(workflowNodeExecutions)
    .set({
      status: "cancelled",
      waitingKind: null,
      waitingEventName: null,
      waitingResourceId: null,
      waitingResourceType: null,
      finishedAt: now,
    })
    .where(
      and(
        isOneOf(workflowNodeExecutions.runId, runIds),
        inArray(workflowNodeExecutions.status, ["pending", "running", "waiting"]),
      ),
    );
  await tx
    .update(workflowNodeExecutions)
    .set({ inputSnapshot: null, output: null, errorDetails: null })
    .where(isOneOf(workflowNodeExecutions.runId, runIds));
  return runIds;
}

/** Keeps `STEP_TIMED_OUT`, drops a sentence that can quote the person. */
const codeOnly = (column: AnyColumn) =>
  sql`case when ${column} ~ '^[A-Z0-9_]+$' then ${column} end`;

async function deleteQueuedEmails(
  tx: Transaction,
  input: { person: PersonalData; subjectIds: string[]; relatedIds: string[] },
): Promise<string[]> {
  const { person } = input;
  const deleted = await tx
    .delete(emailOutbox)
    .where(
      and(
        eq(emailOutbox.workspaceId, person.workspaceId),
        or(
          mentions(emailOutbox.payload, input.subjectIds),
          holdsOneOf(emailOutbox.payload, input.relatedIds),
          // Several emails carry no id. Their key names the record they are
          // about: `interview:<id>:…`, `privacy-request:<id>` (see dedupe-keys).
          isOneOf(sql`split_part(${emailOutbox.dedupeKey}, ':', 2)`, input.relatedIds),
          isOneOf(sql`lower(${emailOutbox.payload}->>'candidateEmail')`, person.emails),
          and(
            eq(emailOutbox.kind, "native.signature.otp"),
            isOneOf(sql`lower(${emailOutbox.payload}->>'recipientEmail')`, person.emails),
          ),
          and(
            eq(emailOutbox.kind, "automation.email"),
            isOneOf(sql`lower(${emailOutbox.payload}->>'to')`, person.emails),
          ),
          // A daily brief can name the person only in the title of a task. Once
          // sent, or a day old, it is just a log.
          and(
            eq(emailOutbox.kind, "brief.digest"),
            or(
              notInArray(emailOutbox.status, ["pending", "processing"]),
              lt(emailOutbox.createdAt, sql`now() - interval '1 day'`),
            ),
          ),
        ),
      ),
    )
    .returning({ id: emailOutbox.id });
  return deleted.map((row) => row.id);
}

async function deleteNotifications(
  tx: Transaction,
  input: { person: PersonalData; subjectIds: string[]; relatedIds: string[] },
): Promise<void> {
  const { person } = input;
  await tx.delete(notifications).where(
    and(
      eq(notifications.workspaceId, person.workspaceId),
      or(
        mentions(notifications.metadata, input.subjectIds),
        holdsOneOf(notifications.metadata, input.relatedIds),
        isOneOf(sql`substring(${notifications.href} from ${UUID_PATTERN})`, input.relatedIds),
        // Older "New task: …" notices do not say which task they are about.
        and(
          eq(notifications.type, "task.assigned"),
          sql`${notifications.metadata}->>'taskId' is null`,
          isOneOf(
            sql`${notifications.metadata}->'copy'->'values'->>'title'`,
            unique(person.tasks.map((task) => task.title)),
          ),
        ),
      ),
    ),
  );
}

async function deleteMail(tx: Transaction, person: PersonalData): Promise<void> {
  const { workspaceId, candidateIds, applicationIds, threadIds, messageIds } = person;
  await tx
    .delete(mailUnificationMigrations)
    .where(
      and(
        eq(mailUnificationMigrations.workspaceId, workspaceId),
        or(
          isOneOf(mailUnificationMigrations.candidateMessageId, person.legacyMessageIds),
          isOneOf(mailUnificationMigrations.mailMessageId, messageIds),
        ),
      ),
    );
  await tx
    .delete(mailIdempotencyKeys)
    .where(
      and(
        eq(mailIdempotencyKeys.workspaceId, workspaceId),
        or(
          isOneOf(mailIdempotencyKeys.threadId, threadIds),
          isOneOf(mailIdempotencyKeys.mailMessageId, messageIds),
          isOneOf(mailIdempotencyKeys.candidateId, candidateIds),
          isOneOf(mailIdempotencyKeys.applicationId, applicationIds),
        ),
      ),
    );
  await tx
    .delete(mailMessages)
    .where(and(eq(mailMessages.workspaceId, workspaceId), isOneOf(mailMessages.id, messageIds)));
  await tx
    .delete(mailThreads)
    .where(and(eq(mailThreads.workspaceId, workspaceId), isOneOf(mailThreads.id, threadIds)));
  await tx
    .delete(candidateMessages)
    .where(and(eq(candidateMessages.workspaceId, workspaceId), isOneOf(candidateMessages.id, person.legacyMessageIds)));
  await tx
    .delete(candidatePortalMagicLinks)
    .where(
      and(
        eq(candidatePortalMagicLinks.workspaceId, workspaceId),
        isOneOf(sql`lower(${candidatePortalMagicLinks.email})`, person.emails),
      ),
    );
}

/**
 * A request nobody signed is erased. A signed one is legal evidence with its
 * own retention period (`SIGNATURE_EVIDENCE_RETENTION_DAYS`): it stays, but no
 * longer points at the candidate or the offer, and closes for whoever had not
 * signed yet, because the document is gone.
 */
async function deleteSignatures(tx: Transaction, person: PersonalData): Promise<void> {
  const { workspaceId } = person;
  const kept = person.envelopes.filter((envelope) => envelope.hasEvidence).map((envelope) => envelope.id);
  const erased = person.envelopes.filter((envelope) => !envelope.hasEvidence).map((envelope) => envelope.id);
  await tx
    .delete(savedSignatures)
    .where(
      and(
        eq(savedSignatures.workspaceId, workspaceId),
        eq(savedSignatures.ownerType, "candidate"),
        isOneOf(savedSignatures.ownerId, person.candidateIds),
      ),
    );
  // Their files are gone, whichever request they came from.
  await tx
    .delete(signatureArtifacts)
    .where(
      and(
        eq(signatureArtifacts.workspaceId, workspaceId),
        or(
          isOneOf(signatureArtifacts.documentId, person.documentIds),
          isOneOf(signatureArtifacts.envelopeId, [...kept, ...erased]),
        ),
      ),
    );
  await tx
    .delete(signatureEnvelopes)
    .where(and(eq(signatureEnvelopes.workspaceId, workspaceId), isOneOf(signatureEnvelopes.id, erased)));
  await tx.update(signatureEnvelopes).set({ offerId: null }).where(isOneOf(signatureEnvelopes.id, kept));
  await tx
    .update(signatureRecipients)
    .set({ clientUserId: null })
    .where(isOneOf(signatureRecipients.envelopeId, kept));
  const now = new Date();
  const closed = await tx
    .update(signatureEnvelopes)
    .set({ status: "voided", voidedAt: now, lastEventAt: now })
    .where(
      and(
        isOneOf(signatureEnvelopes.id, kept),
        notInArray(signatureEnvelopes.status, ["completed", "declined", "voided"]),
      ),
    )
    .returning({ id: signatureEnvelopes.id });
  await tx
    .update(signatureRecipients)
    .set({ status: "voided" })
    .where(
      and(
        isOneOf(signatureRecipients.envelopeId, closed.map((envelope) => envelope.id)),
        ne(signatureRecipients.status, "signed"),
      ),
    );
}
