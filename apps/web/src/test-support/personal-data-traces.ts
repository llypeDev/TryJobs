import { randomUUID } from "node:crypto";

import { eq, sql, type AnyColumn } from "drizzle-orm";

import { db, documentLegalHolds, member, slackDeliveries, webhookDeliveries } from "@tryjobs/db";

import { createIntegrationCopies } from "./integration-copies-fixture";
import { addMember, removeUsers } from "./member-fixture";
import { emailOf, storageKey, type PersonFixture } from "./personal-data-fixture";
import type { PipelineFixture } from "./pipeline-fixture";

/**
 * What the app writes about a person without a foreign key to them: notices,
 * queued emails, history, automation runs, signature requests and the copies
 * integrations keep. Each row has the shape the app gives it, including older
 * shapes that did not say which record they were about.
 */
export async function addTraces(
  person: PersonFixture,
  input: { workspaceId: string; userId: string; jobId: string; stageId: string },
) {
  const { marker, candidateId, applicationId } = person;
  const { workspaceId } = input;
  const email = emailOf(marker);
  const aboutPerson = (column: AnyColumn) => sql`${column}::text like ${`%${marker}%`}`;
  const interviewId = person.id("interviews");
  const offerId = person.id("offers");
  const taskId = person.id("tasks");
  const documentId = person.id("documents");
  const privacyRequestId = person.id("dsar_requests");

  // Someone the recruiter merged into this profile.
  const mergedId = randomUUID();
  await person.add("candidates", {
    first_name: "Merged",
    last_name: "duplicate",
    id: mergedId,
    email: `merged-${mergedId}@merged.invalid`,
    phone: null, location: null, linkedin_url: null, github_url: null, website_url: null, headline: null,
    avatar_url: null, address: null, summary: null, timezone: null, merged_into_id: candidateId,
    skills: [], education_entries: [], experience_entries: [], custom_fields: {},
    deleted_at: new Date().toISOString(),
  });

  const pending = await signatureRequest({ provider: "native", status: "sent", document_id: documentId });
  const challengeId = await person.add("native_signature_otp_challenges", { recipient_id: pending.recipientId });
  const signed = await signatureRequest({ provider: "native", status: "sent", offer_id: offerId });
  await person.add("signature_evidence_events", {
    envelope_id: signed.envelopeId,
    recipient_id: signed.recipientId,
    event_type: "signed",
    payload: { ipAddress: "203.0.113.7", name: marker },
    current_hash: randomUUID(),
    retention_expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  });
  const docuseal = await signatureRequest({ provider: "docuseal", status: "completed", offer_id: offerId });

  async function signatureRequest(values: Record<string, unknown>) {
    const envelopeId = await person.add("signature_envelopes", {
      provider_envelope_id: randomUUID(),
      ...values,
    });
    const recipientId = await person.add("signature_recipients", {
      envelope_id: envelopeId,
      provider_recipient_id: randomUUID(),
      client_user_id: candidateId,
      email,
      name: marker,
    });
    await person.add("signature_events", {
      envelope_id: envelopeId,
      event_key: `event:${envelopeId}`,
      event_type: "sent",
      payload: { recipient: marker },
    });
    // A file of the request itself, such as DocuSeal's completion certificate.
    await person.add("signature_artifacts", {
      envelope_id: envelopeId,
      document_id: null,
      document_version_id: null,
      kind: "certificate",
      storage_key: storageKey(workspaceId, marker, "signatures"),
    });
    return { envelopeId, recipientId };
  }

  async function documentFor(target: Record<string, unknown>, others: Array<Record<string, unknown>> = [], about = marker) {
    const id = await person.add("documents", {
      name: about,
      original_name: `${about}.pdf`,
      mime_type: "application/pdf",
      storage_key: storageKey(workspaceId, about, "documents"),
      checksum: about,
      legacy_candidate_file_id: null,
      signature_envelope_ref_id: null,
      signature_provider: null,
      signature_envelope_id: null,
      signature_url: null,
      fields_snapshot: null,
      fields_signature_snapshot: null,
      manual_signature_note: null,
    });
    for (const association of [target, ...others]) {
      await person.add("document_associations", { document_id: id, ...association });
    }
    return id;
  }
  await documentFor({ target_type: "offer_letter", target_id: offerId });
  await documentFor({ target_type: "offer_letter_superseded", target_id: offerId });
  await documentFor({ target_type: "application", target_id: applicationId });
  await documentFor({ target_type: "offer", target_id: offerId });
  // The benefits guide every offer gets.
  const sharedDocumentId = await documentFor(
    { target_type: "offer", target_id: offerId },
    [{ target_type: "workspace", target_id: null }],
    "benefits-guide",
  );

  await person.add("saved_signatures", {
    owner_type: "candidate",
    owner_id: candidateId,
    storage_key: storageKey(workspaceId, marker, "signatures"),
  });
  await person.add("candidate_portal_magic_links", { email, token_hash: randomUUID() });
  await person.add("email_suppressions", { email, reason: "bounce" });
  await person.add("ai_conversation_candidates", {
    candidate_id: candidateId,
    conversation_id: await person.add("ai_conversations", { candidate_id: null }),
  });
  await person.add("ai_action_receipts", {
    action_id: randomUUID(),
    result: { success: true, data: { candidateId, name: marker } },
  });
  // The daily brief of whoever owes feedback on the person.
  await person.add("member_briefs", {
    user_id: await addMember(workspaceId, "recruiter", "brief"),
    digest_last_sent_on: "2026-03-01", summary_locale: "en", summary_day_key: "2026-03-01", summary_facts_hash: "hash",
    summary_text: JSON.stringify({
      source: "ai",
      sentences: [{ text: marker, itemKeys: [`feedbackIOwe:${person.id("interview_feedback_requests")}`] }],
    }),
  });
  // An automation the assistant tried out with the person as the example.
  const example = { candidate: { id: candidateId, name: marker } };
  await person.add("automation_ai_jobs", {
    actor_id: input.userId, kind: "proposal_simulation", status: "succeeded",
    idempotency_key: `proposal-simulation:${randomUUID()}:${JSON.stringify(example)}`,
    input: { trigger: example }, result: { runs: [{ trigger: example }] }, error: null, locked_by: null, metrics: null,
  });
  const proposalId = await person.add("automation_ai_proposals", {
    actor_id: input.userId, name: "Automation", description: null, workflow_id: null,
    base_content_hash: null, local_snapshot_hash: null, apply_action_id: null,
    graph: {}, layout: {}, operational_policy: null, diff: [], validation_issues: [], redaction_metadata: {},
    simulation: {
      status: "verified", graphHash: "hash", coveragePercent: 100, triggerContext: example, conditionContext: example,
      scenarios: [{ scenario: "all_true", result: { input: marker } }],
    },
  });

  const workflowId = await person.add("workflow_definitions", {
    name: "Workflow", description: null, trigger_event: "application.created",
    trigger: {}, conditions: [], actions: [], published_version_id: null,
  });
  const versionId = await person.add("workflow_definition_versions", {
    workflow_id: workflowId, version: 1, name: "Workflow", description: null, trigger_event: "application.created",
    trigger: {}, conditions: [], actions: [], graph: {}, layout_snapshot: {},
  });
  const run = {
    workflow_id: workflowId,
    trigger_event: "application.created",
    definition_snapshot: {},
    source_event_id: null,
    logical_status: null,
  };
  const legacyRunId = await person.add("workflow_runs", {
    ...run,
    status: "running",
    trigger_payload: { candidate: { id: candidateId, name: marker }, application: { id: applicationId } },
    error: `Could not write to ${email}`,
  });
  await person.add("workflow_run_steps", {
    run_id: legacyRunId, action_type: "send_email", action_input: { to: email }, result: { to: email }, error_code: null,
    effect_key: null,
  });
  // Only says which task it was about: the name is in what it saved to resume.
  const graphRunId = await person.add("workflow_runs", {
    ...run,
    engine_version: 2,
    version_id: versionId,
    status: "running",
    logical_status: "waiting",
    trigger_payload: { task: { id: taskId } },
    context_snapshot: { task: { title: marker } },
    error: "STEP_TIMED_OUT",
  });
  const executionId = await person.add("workflow_node_executions", {
    run_id: graphRunId, node_id: "email", status: "waiting", effect_key: randomUUID(),
    input_snapshot: { to: email }, output: { name: marker }, error_details: { message: marker },
    resolved_port: null, error_code: null, waiting_kind: "event", waiting_event_name: null,
    waiting_resource_id: candidateId, waiting_resource_type: "candidate",
  });
  await person.add("workflow_node_attempts", {
    execution_id: executionId, attempt_no: 1, fence_token: 1, status: "waiting", error_code: null,
    error_details: { message: marker }, provider_ref: null,
  });
  await person.add("workflow_action_effects", {
    run_id: graphRunId, step_index: 0, effect_key: randomUUID(), result: { to: email }, error: `Refused by ${email}`,
  });

  const queued = (kind: string, dedupeKey: string, payload: Record<string, unknown>) =>
    person.add("email_outbox", {
      kind, dedupe_key: dedupeKey, payload, status: "sent", last_error: null, locked_by: null, provider_message_id: null,
    });
  await queued("application.received.candidate", `application-received:${applicationId}:candidate`, {
    candidateEmail: email, candidateFirstName: marker, applicationId,
  });
  await queued("application.received.recruiter", `application-received:${applicationId}:recruiter:${randomUUID()}`, {
    ownerEmail: "recruiter@example.test", candidateName: marker, jobTitle: "Role",
  });
  await queued("interview.scheduled", `interview:${interviewId}:scheduled:1`, {
    candidateEmail: email, candidateName: marker, interviewId,
  });
  await queued("interview.scheduled", `cal-booking:${randomUUID()}:BOOKING_CREATED:`, {
    candidateName: marker, interviewId,
  });
  await queued("interview.interviewer", `interviewer:${randomUUID()}`, {
    interviewerEmail: "interviewer@example.test", candidateName: marker,
    candidateUrl: `https://ats.example.test/dashboard/candidates/${candidateId}`,
  });
  await queued("offer.withdrawn", `offer:${offerId}:withdrawn`, { candidateName: marker, jobTitle: "Role" });
  await queued("privacy.request.received", `privacy-request:${privacyRequestId}`, { candidateName: marker });
  await queued("native.signature.invitation", `native-signature:${pending.envelopeId}:${pending.recipientId}`, {
    recipientEmail: email, recipientName: marker,
  });
  await queued("native.signature.otp", `native-signature-otp:${challengeId}`, { recipientEmail: email });
  // Sent to a colleague, about who had already signed.
  await queued("native.signature.notice", `native-notice:${signed.envelopeId}:${randomUUID()}`, {
    recipientEmail: "recruiter@example.test", signedBefore: [{ name: marker }],
  });
  // The automation was deleted, and its runs with it.
  await queued("automation.email", `workflow:${randomUUID()}`, { to: email, bodyHtml: marker, candidateId: null });
  await queued("automation.email", `workflow:${graphRunId}:node:email`, {
    to: "recruiter@example.test", bodyHtml: marker, candidateId: null,
  });
  // An interview that no longer exists: only the address says who it was.
  const deliveryId = await queued("interview.canceled", `interview:${randomUUID()}:canceled:1`, {
    candidateEmail: email.toUpperCase(), candidateName: marker,
  });

  const notice = (type: string, values: Record<string, unknown>) =>
    person.add("notifications", { type, title: `${marker} notice`, body: marker, href: "/dashboard/inbox", dedupe_key: null, ...values });
  const copy = { key: "applicationCreated", values: { candidateName: marker } };
  await notice("application.created", {
    href: `/dashboard/candidates/${candidateId}`, metadata: { event: "application.created", copy },
  });
  await notice("application.created", {
    href: `/dashboard/candidates/${mergedId}`, metadata: { event: "application.created", copy },
  });
  await notice("candidate.updated", { metadata: { event: "candidate.updated", candidateId, copy } });
  await notice("message.received", {
    href: `/dashboard/inbox?thread=${person.id("mail_threads")}`, metadata: { copy },
  });
  await notice("document.signature_declined", { href: `/dashboard/documents/${documentId}`, metadata: { documentId, copy } });
  await notice("document.submitted", {
    href: `/dashboard/candidates/${candidateId}`, metadata: { requestId: person.id("document_requests"), applicationId, copy },
  });
  await notice("task.due", { metadata: { taskId, copy } });
  await notice("task.assigned", {
    href: "/dashboard/tasks",
    metadata: { copy: { key: "taskAssigned", values: { title: `${marker} title`, actor: "Recruiter" } } },
  });
  await notice("email.bounced", {
    href: "/settings/email/delivery",
    metadata: { outboxId: deliveryId, problem: "bounced", copy: { key: "emailBounced", values: { recipient: email } } },
  });
  await notice("workflow.alert", { metadata: { source: "workflow", runId: graphRunId } });

  const event = (entityType: string, entityId: string, type: string, metadata: Record<string, unknown>) =>
    person.add("activity_events", { entity_type: entityType, entity_id: entityId, type, metadata });
  await event("candidate", candidateId, "note.added", { preview: marker });
  await event("candidate", mergedId, "candidate.updated", { candidateName: marker });
  await event("application", applicationId, "application.created", {
    source: "career_site", jobTitle: "Role", candidateName: marker, resumeFileName: `${marker}.pdf`,
  });
  await event("application", applicationId, "stage.changed", { toStageId: input.stageId, status: "active" });
  await event("document", documentId, "document.uploaded", { title: marker });
  await event("task", taskId, "task.created", { taskId, title: marker });
  // A document a recruiter deleted by hand: only its history is left.
  const removedDocumentId = randomUUID();
  await event("document", removedDocumentId, "document.uploaded", { title: marker });
  await event("document", removedDocumentId, "document.deleted", {
    name: marker, versionCount: 1, targets: [{ type: "candidate", id: candidateId }],
  });
  const otherId = await person.add("candidates", {
    first_name: "Someone", last_name: "Else", email: `${randomUUID()}@example.test`,
    phone: null, location: null, linkedin_url: null, github_url: null, website_url: null, headline: null,
    avatar_url: null, address: null, summary: null, timezone: null,
    skills: [], education_entries: [], experience_entries: [], custom_fields: {},
  });
  await event("candidate", otherId, "candidate.duplicate_detected", {
    matches: [{ candidateId, fullName: marker, email, confidence: "medium", reasons: ["phone"] }],
  });

  const copies = await createIntegrationCopies(input);
  await copies.add({ candidateId, applicationId, email });
  // What the other side answered can repeat what was sent.
  const [webhook] = await db.select().from(webhookDeliveries).where(aboutPerson(webhookDeliveries.payload)).limit(1);
  await person.add("webhook_delivery_attempts", { delivery_id: webhook!.id, response_body: `Received ${email}` });
  const [slack] = await db.select().from(slackDeliveries).where(aboutPerson(slackDeliveries.payload)).limit(1);
  await person.add("slack_delivery_attempts", { delivery_id: slack!.id, error: `Could not send ${email}` });

  return {
    email,
    mergedId,
    otherId,
    proposalId,
    sharedDocumentId,
    legacyRunId,
    graphRunId,
    envelopes: { pending: pending.envelopeId, signed: signed.envelopeId, docuseal: docuseal.envelopeId },
  };
}

export type PersonTraces = Awaited<ReturnType<typeof addTraces>>;

/** Also deletes the team members `addTraces` created, who outlive the workspace. */
export async function cleanupTraces(fx: PipelineFixture | undefined) {
  if (!fx) return;
  const team = await db.select({ id: member.userId }).from(member).where(eq(member.organizationId, fx.workspaceId));
  // Even a released one keeps its document, and with it the workspace.
  await db.delete(documentLegalHolds).where(eq(documentLegalHolds.workspaceId, fx.workspaceId));
  await fx.cleanup();
  await removeUsers(team.map((row) => row.id));
}
