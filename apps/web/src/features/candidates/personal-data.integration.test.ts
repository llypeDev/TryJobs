import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, ne } from "drizzle-orm";

import {
  activityEvents,
  applicationStageHistory,
  applications,
  automationAiProposals,
  candidates,
  db,
  documents,
  interviews,
  offers,
  scorecards,
  signatureEnvelopes,
  signatureRecipients,
  workflowNodeExecutions,
  workflowRuns,
} from "@tryjobs/db";

import {
  allTables,
  createPerson,
  findMarker,
  storedFilesOf,
  type PersonFixture,
} from "@/test-support/personal-data-fixture";
import { addTraces, cleanupTraces, type PersonTraces } from "@/test-support/personal-data-traces";
import { createPipelineFixture, runPipelineIntegration, type PipelineFixture } from "@/test-support/pipeline-fixture";

const mocks = vi.hoisted(() => ({
  storageDelete: vi.fn(),
  archiveSubmission: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/storage", () => ({ storage: { delete: mocks.storageDelete } }));
vi.mock("@/lib/logger", () => {
  const logger = { error: vi.fn((...entry: unknown[]) => console.error(...entry)), warn: vi.fn(), info: vi.fn(), child: () => logger };
  return { createLogger: () => logger, getServerLogger: () => logger };
});
vi.mock("@/lib/esign/config", () => ({ getWorkspaceEsignConfig: vi.fn(async () => ({ provider: "docuseal" })) }));
vi.mock("@/lib/esign/client", () => ({ archiveSubmissionIdempotent: mocks.archiveSubmission }));
vi.mock("@/lib/gcal/sync", () => ({ cancelInterviewGCalEvent: vi.fn(async () => true) }));
vi.mock("@/lib/outlook/teams-sync", () => ({ cancelInterviewTeamsMeeting: vi.fn(async () => true) }));
vi.mock("@/lib/zoom/sync", () => ({ cancelInterviewZoomMeeting: vi.fn(async () => true) }));
vi.mock("@/lib/jitsi/sync", () => ({ cancelInterviewJitsiMeeting: vi.fn(async () => true) }));
vi.mock("@/lib/cal/config", () => ({ getWorkspaceCalConfig: vi.fn(async () => ({})) }));
vi.mock("@/lib/cal/client", () => ({ cancelCalBooking: vi.fn(async () => true) }));

import { permanentlyDeleteCandidate } from "./data";
import { anonymizeCandidateForRetention } from "./retention";

/**
 * What stays on purpose, with the reason in the privacy guide: evidence of a
 * signature until its own retention ends, addresses that must not be mailed
 * again, and who made a privacy request.
 */
const KEPT_ON_PURPOSE = /^(signature_(envelopes|recipients|events|evidence_events)|email_suppressions)\.|^dsar_requests\.requested_by$/;

/** Rows of the person with no text of theirs, so no place for the marker. */
const ROWS_WITHOUT_TEXT = `
  ai_conversation_candidates ai_evaluation_revisions application_stage_history candidate_deletion_jobs
  candidate_duplicate_dismissals candidate_import_rows document_associations document_request_packages
  interview_participants mail_unification_migrations signature_fields
`.trim().split(/\s+/);

/**
 * Tables that never hold anything about a candidate: settings, the team, jobs,
 * templates and counters. `audit_logs` can, and has a retention period of its
 * own that an erasure must not shorten.
 */
const NOT_ABOUT_CANDIDATES = `
  account ai_usage_events api_keys application_questions audit_logs brief_dismissals candidate_imports cron_runs custom_field_definitions custom_roles deployment_bootstrap
  document_access_members document_access_roles document_assignments document_categories document_requirements
  email_template_variants email_template_versions email_templates evaluation_criteria evaluation_rubrics
  external_references instance_update_state integration_health invitation job_approval_requests job_board_settings
  job_embeddings job_hiring_team job_requisition_approvals job_requisitions job_stages job_templates jobs mailboxes
  mcp_authorization_codes mcp_grants mcp_oauth_clients mcp_tokens member member_sender_identity
  oauth_providers oauth_state_nonces org_coverage org_imports org_people org_person_tags org_tags org_units organization
  passkey_challenge passkeys rate_limit_buckets rejection_reasons sample_data_items saved_views scheduled_report_runs
  scheduled_reports scim_tokens security_reauth_challenges session setup_checklist_states sso_provider two_factor
  update_requests user username_history verification webhook_endpoints workflow_approval_votes
  workflow_definition_versions workflow_definitions workflow_document_templates workflow_drafts
  workflow_external_action_buckets workflow_external_action_refunds workflow_run_buckets workflow_webhook_endpoints
  workflow_webhook_receipts workspace_automation_external_action_buckets workspace_automation_policies
  workspace_automation_run_buckets workspace_mcp_settings workspace_secrets workspace_settings
  workspace_update_settings
`.trim().split(/\s+/);

describe.skipIf(!runPipelineIntegration)("personal data of one candidate (database)", { timeout: 60_000 }, () => {
  let fx: PipelineFixture;
  const people = () => ({ ...fx, stageId: fx.stages.applied!.id });

  beforeAll(async () => {
    fx = await createPipelineFixture();
  });
  beforeEach(() => {
    mocks.storageDelete.mockReset().mockResolvedValue(undefined);
    mocks.archiveSubmission.mockReset().mockResolvedValue(true);
  });
  afterAll(() => cleanupTraces(fx));

  async function addPerson(): Promise<PersonFixture & { traces: PersonTraces }> {
    const person = await createPerson(people());
    return { ...person, traces: await addTraces(person, people()) };
  }

  const anonymize = (person: PersonFixture) =>
    anonymizeCandidateForRetention(person.candidateId, fx.workspaceId, 12);
  async function deleteForGood(person: PersonFixture) {
    await db.update(candidates).set({ deletedAt: new Date() }).where(eq(candidates.id, person.candidateId));
    return permanentlyDeleteCandidate(person.candidateId, "system", fx.workspaceId);
  }

  it.each([
    ["anonymization", anonymize, "anonymized"],
    ["permanent deletion", deleteForGood, expect.objectContaining({ ok: true })],
  ])("%s leaves nothing that says who the person was, and nobody else loses anything", async (_name, erase, done) => {
    const person = await addPerson();
    const other = await addPerson();
    // Only the title of a task says who it is about, so every one sent goes.
    await person.add("email_outbox", {
      kind: "brief.digest", dedupe_key: `brief-digest:${randomUUID()}`, status: "sent",
      payload: { to: "recruiter@example.test", bodyHtml: `<li>Call ${person.marker}</li>` },
      last_error: null, locked_by: null, provider_message_id: null,
    });
    const before = await findMarker(other.marker);
    const files = await storedFilesOf(person.marker);
    expect(files.length).toBeGreaterThan(15);

    expect(await erase(person)).toEqual(done);

    const left = Object.keys(await findMarker(person.marker)).filter((column) => !KEPT_ON_PURPOSE.test(column));
    expect(left).toEqual([]);
    expect(mocks.storageDelete.mock.calls.map(([key]) => key).sort()).toEqual(files);
    expect(await findMarker(other.marker)).toEqual(before);
    // Attached to this offer, but it is the guide every offer gets.
    expect(await db.$count(documents, eq(documents.id, person.traces.sharedDocumentId))).toBe(1);
  });

  it("looks at every table", async () => {
    const person = await addPerson();
    const written = new Set(Object.keys(await findMarker(person.marker)).map((column) => column.split(".")[0]!));
    const unknown = (await allTables()).filter(
      (table) => !written.has(table) && ![...ROWS_WITHOUT_TEXT, ...NOT_ABOUT_CANDIDATES].includes(table),
    );
    // A new table is here? If it can hold anything about a candidate, write a
    // row for the person in `personal-data-traces.ts` and see what is left
    // after each flow. If it cannot, add it to NOT_ABOUT_CANDIDATES.
    expect(unknown).toEqual([]);
  });

  it("keeps what the reports count when it anonymizes", async () => {
    const person = await addPerson();
    const one = <T>(rows: T[]) => {
      expect(rows).toHaveLength(1);
      return rows[0]!;
    };
    const read = async () => ({
      application: one(await db.select().from(applications).where(eq(applications.id, person.applicationId))),
      interview: one(await db.select().from(interviews).where(eq(interviews.candidateId, person.candidateId))),
      offer: one(await db.select().from(offers).where(eq(offers.candidateId, person.candidateId))),
      scorecard: one(await db.select().from(scorecards).where(eq(scorecards.candidateId, person.candidateId))),
      moves: await db.$count(applicationStageHistory, eq(applicationStageHistory.applicationId, person.applicationId)),
    });
    const before = await read();

    expect(await anonymize(person)).toBe("anonymized");

    const after = await read();
    expect(after.moves).toBe(before.moves);
    const { status, source, appliedAt, currentStageId, rejectionReasonCode, updatedAt } = before.application;
    expect(after.application).toMatchObject({ status, source, appliedAt, currentStageId, rejectionReasonCode, updatedAt });
    expect(after.application.snapshot).toEqual({
      channel: "career_site",
      attribution: { sourceParam: "newsletter", medium: "email" },
    });
    const { type, mode, scheduledAt, durationMins, interviewerId } = before.interview;
    expect(after.interview).toMatchObject({ type, mode, scheduledAt, durationMins, interviewerId, updatedAt: before.interview.updatedAt });
    expect(after.offer).toMatchObject({ status: "declined", salaryAmount: 5_000, declineReasonCode: "salary", updatedAt: before.offer.updatedAt });
    expect(after.offer.title).toMatch(/^Fixture job/);
    expect(after.scorecard).toMatchObject({ rating: before.scorecard.rating, criteria: [{ label: "Communication", score: 4 }], comment: null });

    const history = await db
      .select({ type: activityEvents.type, metadata: activityEvents.metadata })
      .from(activityEvents)
      .where(inArray(activityEvents.entityId, [person.candidateId, person.applicationId]))
      .orderBy(activityEvents.type);
    expect(history).toEqual([
      { type: "application.created", metadata: { source: "career_site", jobTitle: "Role" } },
      { type: "candidate.anonymized", metadata: expect.objectContaining({ reason: "data_retention", thresholdMonths: 12 }) },
      { type: "note.added", metadata: {} },
      { type: "stage.changed", metadata: { toStageId: fx.stages.applied!.id, status: "active" } },
    ]);
  });

  it("stops an automation that was waiting on the person and clears what it stored", async () => {
    const person = await addPerson();
    expect(await anonymize(person)).toBe("anonymized");

    const runs = await db
      .select()
      .from(workflowRuns)
      .where(inArray(workflowRuns.id, [person.traces.legacyRunId, person.traces.graphRunId]))
      .orderBy(workflowRuns.engineVersion);
    expect(runs).toEqual([
      expect.objectContaining({ status: "cancelled", logicalStatus: null, triggerPayload: null, error: null }),
      expect.objectContaining({
        status: "cancelled", logicalStatus: "cancelled", triggerPayload: null, contextSnapshot: null,
        // A code says nothing about the person and still explains the run.
        error: "STEP_TIMED_OUT",
      }),
    ]);
    const [execution] = await db
      .select()
      .from(workflowNodeExecutions)
      .where(eq(workflowNodeExecutions.runId, person.traces.graphRunId));
    expect(execution).toMatchObject({ status: "cancelled", waitingKind: null, waitingResourceId: null, output: null });
  });

  it("keeps the verdict of an automation that was tried out with the person", async () => {
    const person = await addPerson();
    const tried = eq(automationAiProposals.workspaceId, fx.workspaceId);
    await db.delete(automationAiProposals).where(and(tried, ne(automationAiProposals.id, person.traces.proposalId)));
    expect(await deleteForGood(person)).toMatchObject({ ok: true });
    expect(await db.select({ simulation: automationAiProposals.simulation }).from(automationAiProposals).where(tried)).toEqual([
      {
        simulation: {
          status: "verified", graphHash: "hash", coveragePercent: 100,
          scenarios: [], triggerContext: {}, conditionContext: null,
        },
      },
    ]);
  });

  it("deletes someone with a signature made inside TryJobs and keeps only the evidence, closed", async () => {
    const person = await addPerson();
    const { pending, signed, docuseal } = person.traces.envelopes;
    const [remote] = await db.select().from(signatureEnvelopes).where(eq(signatureEnvelopes.id, docuseal));

    expect(await deleteForGood(person)).toMatchObject({ ok: true, stats: { externalSignatureRequests: 1 } });

    // Only DocuSeal has a copy to archive.
    expect(mocks.archiveSubmission.mock.calls.map(([, id]) => id)).toEqual([remote!.providerEnvelopeId]);
    const left = await db.select().from(signatureEnvelopes).where(inArray(signatureEnvelopes.id, [pending, signed, docuseal]));
    // Someone had signed it and another person had not: nobody is asked again.
    expect(left).toEqual([expect.objectContaining({ id: signed, offerId: null, status: "voided" })]);
    expect(await db.select().from(signatureRecipients).where(eq(signatureRecipients.envelopeId, signed))).toEqual([
      expect.objectContaining({ clientUserId: null, status: "voided" }),
    ]);
  });

  it("does not delete someone whose DocuSeal request could not be archived", async () => {
    const person = await addPerson();
    mocks.archiveSubmission.mockResolvedValue(false);
    expect(await deleteForGood(person)).toMatchObject({ ok: false });
    expect(await db.$count(candidates, eq(candidates.id, person.candidateId))).toBe(1);
  });

  it("deletes the empty profiles merged into the person, which would show up in the trash", async () => {
    const person = await addPerson();
    expect(await deleteForGood(person)).toMatchObject({ ok: true });
    expect(await db.$count(candidates, eq(candidates.id, person.traces.mergedId))).toBe(0);
    expect(await db.$count(candidates, eq(candidates.id, person.traces.otherId))).toBe(1);
  });
});
