import "server-only";

import { and, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";

import {
  activityEvents,
  aiEvaluations,
  applicationAnswers,
  applications,
  candidateDuplicateDismissals,
  candidateEmbeddings,
  candidateFiles,
  candidateNotes,
  candidatePortalChallenges,
  candidatePortalCodes,
  candidatePortalCredentials,
  candidatePortalNotifications,
  candidatePortalPasskeys,
  candidatePortalSessions,
  candidateReferrals,
  candidateTags,
  candidates,
  consentRecords,
  db,
  documentRequestPackages,
  documentRequests,
  dsarRequests,
  evaluationJobs,
  interviewFeedbackRequests,
  interviewSyncs,
  interviews,
  jobs,
  offerApprovals,
  offers,
  poolEntries,
  scorecards,
} from "@tryjobs/db";

import { deleteConversationsForCandidate } from "@/features/ai-chat/data";
import { applicationOriginSql } from "@/features/applications/origin-sql";
import { OFFER_LETTER_TARGET_TYPES } from "@/lib/esign/offer-letter-targets";
import { createLogger } from "@/lib/logger";

import { collectPersonalData, deleteStoredFiles, isOneOf, type PersonalData } from "./personal-data";
import { deletePersonalData } from "./personal-data-erasure";

const log = createLogger("candidate-retention");

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * What an anonymization erases, saved in its history event. Raise it when it
 * starts to erase something it used to leave: people anonymized by an earlier
 * version are then finished too (see `findUnfinishedAnonymizations`).
 */
const ANONYMIZATION_VERSION = 2;

export type RetentionOutcome =
  | "anonymized"
  | "skipped_blocking_status"
  | "skipped_legal_hold"
  | "failed";

type DueCandidate = { id: string; workspaceId: string; thresholdMonths: number };

/** Someone in a pipeline, or hired. Expects the candidate as `c`. */
const isActiveOrHired = sql`exists (
  select 1 from "applications" a2
  where a2."candidate_id" = c."id" and a2."status" in ('active', 'hired')
)`;

/**
 * One of the person's documents is under a legal hold. The run would skip them
 * anyway: leaving them out of the batch keeps a few people on hold from taking
 * every place in it. Expects the candidate as `c`.
 */
const isOnLegalHold = sql`exists (
  select 1 from "document_legal_holds" h
  where h."workspace_id" = c."workspace_id" and h."released_at" is null and (
    exists (
      select 1 from "document_associations" d
      where d."document_id" = h."document_id" and (
        (d."target_type" = 'candidate' and d."target_id" = c."id")
        or (d."target_type" = 'application' and d."target_id" in (
          select a3."id" from "applications" a3 where a3."candidate_id" = c."id"
        ))
        or (d."target_type" in (${sql.join(OFFER_LETTER_TARGET_TYPES.map((type) => sql`${type}`), sql`, `)}) and d."target_id" in (
          select o."id" from "offers" o where o."candidate_id" = c."id"
        ))
      )
    )
    or exists (
      select 1 from "document_requests" r
      where r."document_id" = h."document_id" and r."candidate_id" = c."id"
    )
    or exists (
      select 1 from "documents" doc
      inner join "candidate_files" f on f."id" = doc."legacy_candidate_file_id"
      where doc."id" = h."document_id" and f."candidate_id" = c."id"
    )
  )
)`;

/**
 * Candidates whose last activity is older than their workspace's retention
 * window (applicants or talent-pool, whichever applies), for workspaces that
 * opted into automatic enforcement. Candidates still in an active pipeline or
 * already hired never qualify — enforced here AND re-checked per-candidate in
 * `anonymizeCandidateForRetention` to close any TOCTOU gap.
 */
export async function findDueCandidatesForRetention(
  limit: number,
): Promise<DueCandidate[]> {
  const rows = (await db.execute(sql`
    select c."id" as "id", c."workspace_id" as "workspace_id",
      case
        when exists (
          select 1 from "pool_entries" pe
          where pe."candidate_id" = c."id" and pe."removed_at" is null
        ) then ws."data_retention_talent_pool_months"
        else ws."data_retention_applicants_months"
      end as "threshold_months"
    from "candidates" c
    inner join "workspace_settings" ws on ws."organization_id" = c."workspace_id"
    where ws."data_retention_enabled" = true
      and c."deleted_at" is null
      and c."anonymized_at" is null
      and not ${isActiveOrHired}
      and greatest(
        c."updated_at",
        coalesce((select max(a."updated_at") from "applications" a where a."candidate_id" = c."id"), c."updated_at")
      ) <= now() - (
        (case
          when exists (
            select 1 from "pool_entries" pe
            where pe."candidate_id" = c."id" and pe."removed_at" is null
          ) then ws."data_retention_talent_pool_months"
          else ws."data_retention_applicants_months"
        end)::text || ' months'
      )::interval
      and not ${isOnLegalHold}
    order by c."updated_at" asc
    limit ${limit}
  `)) as unknown as Array<{ id: string; workspace_id: string; threshold_months: number }>;

  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspace_id,
    thresholdMonths: row.threshold_months,
  }));
}

/**
 * People anonymized by an earlier version, which left part of their data. They
 * are finished even where automatic retention was switched off since: they were
 * already meant to be anonymous.
 */
export async function findUnfinishedAnonymizations(
  limit: number,
): Promise<Array<{ id: string; workspaceId: string }>> {
  const rows = (await db.execute(sql`
    select c."id" as "id", c."workspace_id" as "workspace_id"
    from "candidates" c
    where c."anonymized_at" is not null
      and not exists (
        select 1 from "activity_events" e
        where e."entity_type" = 'candidate' and e."entity_id" = c."id"
          and e."type" = 'candidate.anonymized'
          and e."metadata"->'version' >= to_jsonb(${ANONYMIZATION_VERSION}::int)
      )
      and not ${isActiveOrHired}
      and not ${isOnLegalHold}
    order by c."anonymized_at" asc
    limit ${limit}
  `)) as unknown as Array<{ id: string; workspace_id: string }>;
  return rows.map((row) => ({ id: row.id, workspaceId: row.workspace_id }));
}

/**
 * Anonymize one candidate for data-retention compliance: erase what identifies
 * them everywhere TryJobs keeps it, and keep the candidate, applications,
 * stage history, ratings, interview times and offer amounts for historical
 * metrics. Idempotent (guarded by `anonymizedAt is null`) and safe to retry —
 * storage deletion happens before any DB write, and the whole write set is one
 * transaction. Calendars and signature providers are not contacted.
 */
export async function anonymizeCandidateForRetention(
  candidateId: string,
  workspaceId: string,
  thresholdMonths: number,
): Promise<RetentionOutcome> {
  return anonymize({ candidateId, workspaceId, thresholdMonths });
}

/** Erase what an earlier version left of someone it had anonymized. */
export async function finishAnonymization(
  candidateId: string,
  workspaceId: string,
): Promise<RetentionOutcome> {
  return anonymize({ candidateId, workspaceId, thresholdMonths: null });
}

async function anonymize(input: {
  candidateId: string;
  workspaceId: string;
  /** Null for someone already anonymized. */
  thresholdMonths: number | null;
}): Promise<RetentionOutcome> {
  const { candidateId, workspaceId, thresholdMonths } = input;
  const [blocking] = await db
    .select({ id: applications.id })
    .from(applications)
    .where(and(eq(applications.candidateId, candidateId), inArray(applications.status, ["active", "hired"])))
    .limit(1);
  if (blocking) return "skipped_blocking_status";

  const inExpectedState = and(
    eq(candidates.id, candidateId),
    eq(candidates.workspaceId, workspaceId),
    thresholdMonths === null ? isNotNull(candidates.anonymizedAt) : isNull(candidates.anonymizedAt),
  );
  const [candidate] = await db.select({ id: candidates.id }).from(candidates).where(inExpectedState).limit(1);
  const person = candidate ? await collectPersonalData({ workspaceId, candidateId }) : null;
  if (!person) return "failed";
  if (person.onLegalHold) return "skipped_legal_hold";

  if (!(await deleteStoredFiles(person))) {
    log.error({ candidateId }, "retention: could not erase every stored object, will retry next run");
    return "failed";
  }

  try {
    await deleteConversationsForCandidate(candidateId, workspaceId);
    await db.transaction(async (tx) => {
      await deletePersonalData(tx, person);
      await deleteRowsOf(tx, person);
      await reduceRowsToMetrics(tx, person);

      const now = new Date();
      const [updated] = await tx
        .update(candidates)
        .set({
          firstName: "Candidato",
          lastName: "anonimizado",
          email: `redacted+${candidateId}@anonymized.invalid`,
          phone: null,
          address: null,
          location: null,
          linkedinUrl: null,
          githubUrl: null,
          websiteUrl: null,
          avatarUrl: null,
          headline: null,
          summary: null,
          skills: [],
          experienceYears: null,
          educationEntries: [],
          experienceEntries: [],
          customFields: {},
          timezone: null,
          preferredEmailLocale: null,
          ...(thresholdMonths === null
            ? { updatedAt: sql`${candidates.updatedAt}` }
            : { anonymizedAt: now, updatedAt: now }),
        })
        .where(inExpectedState)
        .returning({ id: candidates.id });
      if (!updated) throw new Error("Candidate was already anonymized or removed.");

      await recordAnonymization(tx, { person, thresholdMonths });
    });
  } catch (error) {
    log.error({ error, candidateId }, "retention: anonymization transaction failed");
    return "failed";
  }

  return "anonymized";
}

/** Rows that are only about who the person is: nothing in them is a metric. */
async function deleteRowsOf(tx: Transaction, person: PersonalData): Promise<void> {
  const { candidateId } = person;
  const tables: Array<PgTable & { candidateId: AnyPgColumn }> = [
    candidateNotes,
    candidateTags,
    candidateFiles,
    aiEvaluations,
    candidateEmbeddings,
    evaluationJobs,
    candidatePortalSessions,
    candidatePortalCodes,
    candidatePortalChallenges,
    candidatePortalCredentials,
    candidatePortalPasskeys,
    candidatePortalNotifications,
    documentRequests,
    documentRequestPackages,
  ];
  for (const table of tables) {
    await tx.delete(table).where(eq(table.candidateId, candidateId));
  }
  await tx
    .delete(candidateDuplicateDismissals)
    .where(
      or(
        eq(candidateDuplicateDismissals.candidateAId, candidateId),
        eq(candidateDuplicateDismissals.candidateBId, candidateId),
      ),
    );
  await tx.delete(applicationAnswers).where(isOneOf(applicationAnswers.applicationId, person.applicationIds));
  await tx.delete(interviewSyncs).where(isOneOf(interviewSyncs.interviewId, person.interviewIds));
}

/**
 * What a history event still says about an anonymized person: which records it
 * is about and what happened, never names, previews of notes or file names.
 */
const KEPT_EVENT_FIELDS = [
  "applicationId",
  "jobId",
  "interviewId",
  "offerId",
  "taskId",
  "stageId",
  "fromStageId",
  "toStageId",
  "fromStatus",
  "toStatus",
  "status",
  "decision",
  "source",
  "type",
  "mode",
  "reasonCode",
  "reasonLabel",
  "emailSent",
  "bulk",
  "via",
  "delivery",
  "jobTitle",
  "toOwnerName",
  "reviewerNames",
];

/**
 * Rows the reports count stay, without what was written about the person. Their
 * `updated_at` does not move: nobody worked on them.
 */
async function reduceRowsToMetrics(tx: Transaction, person: PersonalData): Promise<void> {
  const { candidateId, applicationIds, interviewIds, offerIds } = person;
  await tx
    .update(applications)
    .set({
      coverLetter: null,
      rejectionNote: null,
      inboundToken: null,
      // Where the application came from is a metric. The rest is the profile.
      snapshot: applicationOriginSql,
      updatedAt: sql`${applications.updatedAt}`,
    })
    .where(isOneOf(applications.id, applicationIds));
  await tx
    .update(scorecards)
    .set({ comment: null, updatedAt: sql`${scorecards.updatedAt}` })
    .where(eq(scorecards.candidateId, candidateId));
  await tx
    .update(interviews)
    .set({
      title: null,
      location: null,
      notes: null,
      briefContent: null,
      meetLink: null,
      candidateMessage: null,
      rescheduleRequestNote: null,
      calBookingUid: null,
      gcalEventId: null,
      teamsMeetingId: null,
      zoomMeetingId: null,
      jitsiRoom: null,
      updatedAt: sql`${interviews.updatedAt}`,
    })
    .where(isOneOf(interviews.id, interviewIds));
  await tx
    .update(interviewFeedbackRequests)
    .set({ note: null, updatedAt: sql`${interviewFeedbackRequests.updatedAt}` })
    .where(
      or(
        isOneOf(interviewFeedbackRequests.applicationId, applicationIds),
        isOneOf(interviewFeedbackRequests.interviewId, interviewIds),
      ),
    );
  await tx
    .update(offers)
    .set({
      title: sql`(select ${jobs.title} from ${jobs} where ${jobs.id} = ${offers.jobId})`,
      equity: null,
      notes: null,
      declineReason: null,
      signatureEnvelopeRefId: null,
      esignSubmissionId: null,
      updatedAt: sql`${offers.updatedAt}`,
    })
    .where(isOneOf(offers.id, offerIds));
  await tx
    .update(offerApprovals)
    .set({ requestNote: null, decisionComment: null, updatedAt: sql`${offerApprovals.updatedAt}` })
    .where(isOneOf(offerApprovals.offerId, offerIds));
  await tx
    .update(candidateReferrals)
    .set({ note: null, updatedAt: sql`${candidateReferrals.updatedAt}` })
    .where(eq(candidateReferrals.candidateId, candidateId));
  await tx
    .update(poolEntries)
    .set({ reason: null, updatedAt: sql`${poolEntries.updatedAt}` })
    .where(eq(poolEntries.candidateId, candidateId));
  await tx
    .update(consentRecords)
    .set({ ipAddress: null, userAgent: null })
    .where(eq(consentRecords.candidateId, candidateId));
  // A closed privacy request keeps the address that made it, as proof it was
  // answered, but no longer says whose record this was.
  await tx
    .update(dsarRequests)
    .set({ candidateId: null, updatedAt: sql`${dsarRequests.updatedAt}` })
    .where(and(eq(dsarRequests.candidateId, candidateId), inArray(dsarRequests.status, ["completed", "denied"])));
  await tx
    .update(activityEvents)
    .set({
      metadata: sql`(
        select coalesce(jsonb_object_agg(kept."key", kept."value"), '{}'::jsonb)
        from jsonb_each(case when jsonb_typeof(${activityEvents.metadata}) = 'object' then ${activityEvents.metadata} else '{}'::jsonb end) as kept
        where ${inArray(sql`kept."key"`, KEPT_EVENT_FIELDS)}
      )`,
      updatedAt: sql`${activityEvents.updatedAt}`,
    })
    .where(
      and(
        eq(activityEvents.workspaceId, person.workspaceId),
        ne(activityEvents.type, "candidate.anonymized"),
        or(
          and(eq(activityEvents.entityType, "candidate"), isOneOf(activityEvents.entityId, person.candidateIds)),
          and(eq(activityEvents.entityType, "application"), isOneOf(activityEvents.entityId, applicationIds)),
        ),
      ),
    );
}

async function recordAnonymization(
  tx: Transaction,
  input: { person: PersonalData; thresholdMonths: number | null },
): Promise<void> {
  const { workspaceId, candidateId, counts } = input.person;
  if (input.thresholdMonths === null) {
    const finished = await tx
      .update(activityEvents)
      .set({
        metadata: sql`coalesce(${activityEvents.metadata}, '{}'::jsonb) || jsonb_build_object('version', ${ANONYMIZATION_VERSION}::int)`,
        updatedAt: sql`${activityEvents.updatedAt}`,
      })
      .where(
        and(
          eq(activityEvents.workspaceId, workspaceId),
          eq(activityEvents.entityType, "candidate"),
          eq(activityEvents.entityId, candidateId),
          eq(activityEvents.type, "candidate.anonymized"),
        ),
      )
      .returning({ id: activityEvents.id });
    if (finished.length > 0) return;
  }
  await tx.insert(activityEvents).values({
    workspaceId,
    actorId: null,
    entityType: "candidate",
    entityId: candidateId,
    type: "candidate.anonymized",
    metadata: {
      reason: "data_retention",
      version: ANONYMIZATION_VERSION,
      ...(input.thresholdMonths === null
        ? {}
        : { thresholdMonths: input.thresholdMonths, documentsDeleted: counts.documents }),
    },
  });
}
