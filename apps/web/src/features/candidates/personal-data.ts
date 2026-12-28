import "server-only";

import {
  and,
  eq,
  inArray,
  isNull,
  notInArray,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from "drizzle-orm";

import {
  activityEvents,
  applications,
  candidateFiles,
  candidateMessages,
  candidates,
  db,
  documentAssociations,
  documentLegalHolds,
  documentRequests,
  documentVersions,
  documents,
  dsarRequests,
  interviewFeedbackRequests,
  interviews,
  jobs,
  mailAttachments,
  mailMessages,
  mailThreads,
  member,
  offers,
  organization,
  savedSignatures,
  signatureArtifacts,
  signatureEnvelopes,
  signatureEvidenceEvents,
  signatureRecipients,
  tasks,
  user,
  workspaceSettings,
} from "@tryjobs/db";

import { OFFER_LETTER_TARGET_TYPES } from "@/lib/esign/offer-letter-targets";
import { resumeKeyFromUrl } from "@/lib/resume/storage-key";
import { storage } from "@/lib/storage";
import { workspaceStorageKeyFromUrl } from "@/lib/workspace-storage-key";

import { mentions } from "./integration-copies";

/**
 * Personal data of one candidate, wherever TryJobs keeps it.
 *
 * Deleting the candidate row is not enough. Documents, messages, notices,
 * queued emails, automation runs and signature requests point at the person
 * without a foreign key, or with one that only sets the column to null, and
 * files live in object storage. Permanent deletion and retention anonymization
 * both collect the person here and erase the same things (see
 * `personal-data-erasure.ts`), so neither can miss one the other knows about.
 * `personal-data.integration.test.ts` writes a person into every table and
 * proves nothing is left.
 */
export type PersonalData = {
  workspaceId: string;
  candidateId: string;
  /** The profile, and the empty shells of duplicates merged into it. */
  candidateIds: string[];
  applicationIds: string[];
  interviewIds: string[];
  offerIds: string[];
  /** Addresses only this profile has, in lower case. */
  emails: string[];
  tasks: Array<{ id: string; title: string }>;
  /** Including the ones a recruiter already deleted: their history stays. */
  documentIds: string[];
  /** Document, privacy and feedback requests: notices call them `requestId`. */
  requestIds: string[];
  /** Conversations to delete whole, including messages nobody linked. */
  threadIds: string[];
  messageIds: string[];
  legacyMessageIds: string[];
  envelopes: Array<{
    id: string;
    provider: string;
    providerEnvelopeId: string;
    status: string;
    /** Someone signed inside TryJobs: kept as evidence until it expires. */
    hasEvidence: boolean;
  }>;
  /** Every stored file that is only this person's. */
  storageKeys: string[];
  /** A document is under a legal hold: nothing may be erased. */
  onLegalHold: boolean;
  counts: {
    candidateFiles: number;
    documents: number;
    documentVersions: number;
    legacyMessages: number;
    mailAttachments: number;
    signatureArtifacts: number;
    savedSignatures: number;
  };
};

export const unique = <T>(values: Array<T | null | undefined>): T[] => [
  ...new Set(values.filter((value): value is T => value !== null && value !== undefined)),
];

/** `in (...)` that is simply false for an empty list. */
export const isOneOf = (column: AnyColumn | SQL, values: string[]): SQL =>
  values.length > 0 ? inArray(sql`${column}`, values) : sql`false`;

export async function collectPersonalData(input: {
  workspaceId: string;
  candidateId: string;
  /**
   * Also take the conversations with the person's address that nobody linked to
   * the profile. Only an erasure should: when a retention period ends, a recent
   * message from the same address may be a new contact.
   */
  includeUnlinkedMail?: boolean;
}): Promise<PersonalData | null> {
  const { workspaceId, candidateId } = input;
  const [candidate] = await db
    .select({ email: candidates.email, avatarUrl: candidates.avatarUrl })
    .from(candidates)
    .where(and(eq(candidates.id, candidateId), eq(candidates.workspaceId, workspaceId)))
    .limit(1);
  if (!candidate) return null;

  const [mergedRows, applicationRows] = await Promise.all([
    db
      .select({ id: candidates.id })
      .from(candidates)
      .where(and(eq(candidates.workspaceId, workspaceId), eq(candidates.mergedIntoId, candidateId))),
    db
      .select({
        id: applications.id,
        email: sql<string | null>`${applications.snapshot}->>'email'`,
        resumeUrl: sql<string | null>`${applications.snapshot}->>'resumeUrl'`,
        photoUrl: sql<string | null>`${applications.snapshot}->>'photoUrl'`,
      })
      .from(applications)
      .where(and(eq(applications.workspaceId, workspaceId), eq(applications.candidateId, candidateId))),
  ]);
  const candidateIds = [candidateId, ...mergedRows.map((row) => row.id)];
  const applicationIds = applicationRows.map((row) => row.id);
  const emails = await addressesOnlyOf({
    workspaceId,
    candidateIds,
    addresses: [candidate.email, ...applicationRows.map((row) => row.email)],
  });

  /** Rows with a candidate and an application column. */
  const ofPerson = (table: { workspaceId: AnyColumn; candidateId: AnyColumn; applicationId: AnyColumn }) =>
    and(
      eq(table.workspaceId, workspaceId),
      or(isOneOf(table.candidateId, candidateIds), isOneOf(table.applicationId, applicationIds)),
    );
  const ofNobody = and(
    eq(mailThreads.workspaceId, workspaceId),
    isNull(mailThreads.candidateId),
    isNull(mailThreads.applicationId),
    isOneOf(
      sql`lower(${mailThreads.participantEmail})`,
      input.includeUnlinkedMail ? await withoutTeamAddresses(workspaceId, emails) : [],
    ),
  );

  const [
    interviewRows,
    offerRows,
    taskRows,
    documentRequestRows,
    privacyRequestRows,
    feedbackRequestRows,
    threadRows,
    linkedMessageRows,
    legacyMessageRows,
    fileRows,
    signatureRows,
  ] = await Promise.all([
    db.select({ id: interviews.id }).from(interviews).where(ofPerson(interviews)),
    db
      .select({ id: offers.id, envelopeId: offers.signatureEnvelopeRefId })
      .from(offers)
      .where(ofPerson(offers)),
    db.select({ id: tasks.id, title: tasks.title }).from(tasks).where(ofPerson(tasks)),
    db
      .select({ id: documentRequests.id, documentId: documentRequests.documentId })
      .from(documentRequests)
      .where(ofPerson(documentRequests)),
    db
      .select({ id: dsarRequests.id })
      .from(dsarRequests)
      .where(and(eq(dsarRequests.workspaceId, workspaceId), isOneOf(dsarRequests.candidateId, candidateIds))),
    db
      .select({ id: interviewFeedbackRequests.id })
      .from(interviewFeedbackRequests)
      .leftJoin(interviews, eq(interviews.id, interviewFeedbackRequests.interviewId))
      .where(
        and(
          eq(interviewFeedbackRequests.workspaceId, workspaceId),
          or(isOneOf(interviewFeedbackRequests.applicationId, applicationIds), ofPerson(interviews)),
        ),
      ),
    db
      .select({ id: mailThreads.id })
      .from(mailThreads)
      .where(or(ofPerson(mailThreads), ofNobody)),
    db
      .select({
        id: mailMessages.id,
        threadId: mailMessages.threadId,
        threadCandidateId: mailThreads.candidateId,
      })
      .from(mailMessages)
      .innerJoin(mailThreads, eq(mailThreads.id, mailMessages.threadId))
      .where(ofPerson(mailMessages)),
    db
      .select({ id: candidateMessages.id, attachments: candidateMessages.attachments })
      .from(candidateMessages)
      .where(ofPerson(candidateMessages)),
    db
      .select({ id: candidateFiles.id, fileUrl: candidateFiles.fileUrl })
      .from(candidateFiles)
      .where(and(eq(candidateFiles.workspaceId, workspaceId), isOneOf(candidateFiles.candidateId, candidateIds))),
    db
      .select({ storageKey: savedSignatures.storageKey })
      .from(savedSignatures)
      .where(
        and(
          eq(savedSignatures.workspaceId, workspaceId),
          eq(savedSignatures.ownerType, "candidate"),
          isOneOf(savedSignatures.ownerId, candidateIds),
        ),
      ),
  ]);
  const offerIds = offerRows.map((row) => row.id);
  const threadIds = unique([
    ...threadRows.map((row) => row.id),
    // A message filed under this person inside someone else's conversation goes
    // alone.
    ...linkedMessageRows
      .filter((row) => !row.threadCandidateId || candidateIds.includes(row.threadCandidateId))
      .map((row) => row.threadId),
  ]);

  const [associatedRows, offerDocumentRows, legacyDocumentRows, deletedDocumentRows, messageRows] = await Promise.all([
    db
      .select({ documentId: documentAssociations.documentId })
      .from(documentAssociations)
      .where(
        and(
          eq(documentAssociations.workspaceId, workspaceId),
          or(
            and(eq(documentAssociations.targetType, "candidate"), isOneOf(documentAssociations.targetId, candidateIds)),
            and(eq(documentAssociations.targetType, "application"), isOneOf(documentAssociations.targetId, applicationIds)),
            and(
              inArray(documentAssociations.targetType, [...OFFER_LETTER_TARGET_TYPES]),
              isOneOf(documentAssociations.targetId, offerIds),
            ),
          ),
        ),
      ),
    // A file attached to an offer is the person's only when nothing else uses
    // it: the same benefits guide is attached to many offers.
    db
      .select({ documentId: documentAssociations.documentId })
      .from(documentAssociations)
      .where(
        and(
          eq(documentAssociations.workspaceId, workspaceId),
          eq(documentAssociations.targetType, "offer"),
          isOneOf(documentAssociations.targetId, offerIds),
          sql`not exists (
            select 1 from ${documentAssociations} as elsewhere
            where elsewhere."document_id" = ${documentAssociations.documentId}
              and (
                elsewhere."target_id" is null
                or not ${isOneOf(sql`elsewhere."target_id"`, [...candidateIds, ...applicationIds, ...offerIds])}
              )
          )`,
        ),
      ),
    db
      .select({ id: documents.id })
      .from(documents)
      .where(
        and(
          eq(documents.workspaceId, workspaceId),
          isOneOf(documents.legacyCandidateFileId, fileRows.map((row) => row.id)),
        ),
      ),
    db
      .select({ id: activityEvents.entityId })
      .from(activityEvents)
      .where(
        and(
          eq(activityEvents.workspaceId, workspaceId),
          eq(activityEvents.type, "document.deleted"),
          mentions(activityEvents.metadata, [...candidateIds, ...applicationIds, ...offerIds]),
        ),
      ),
    db
      .select({ id: mailMessages.id })
      .from(mailMessages)
      .where(and(eq(mailMessages.workspaceId, workspaceId), isOneOf(mailMessages.threadId, threadIds))),
  ]);
  const documentIds = unique([
    ...associatedRows.map((row) => row.documentId),
    ...offerDocumentRows.map((row) => row.documentId),
    ...legacyDocumentRows.map((row) => row.id),
    ...documentRequestRows.map((row) => row.documentId),
    ...deletedDocumentRows.map((row) => row.id),
  ]);
  const messageIds = unique([...messageRows, ...linkedMessageRows].map((row) => row.id));

  const [documentRows, versionRows, holdRows, attachmentRows, recipientRows] = await Promise.all([
    db
      .select({ storageKey: documents.storageKey, envelopeId: documents.signatureEnvelopeRefId })
      .from(documents)
      .where(and(eq(documents.workspaceId, workspaceId), isOneOf(documents.id, documentIds))),
    db
      .select({ storageKey: documentVersions.storageKey })
      .from(documentVersions)
      .where(and(eq(documentVersions.workspaceId, workspaceId), isOneOf(documentVersions.documentId, documentIds))),
    db
      .select({ id: documentLegalHolds.id })
      .from(documentLegalHolds)
      .where(and(isOneOf(documentLegalHolds.documentId, documentIds), isNull(documentLegalHolds.releasedAt)))
      .limit(1),
    db
      .select({ storageKey: mailAttachments.storageKey })
      .from(mailAttachments)
      .where(and(eq(mailAttachments.workspaceId, workspaceId), isOneOf(mailAttachments.messageId, messageIds))),
    db
      .select({ envelopeId: signatureRecipients.envelopeId })
      .from(signatureRecipients)
      .where(
        and(
          eq(signatureRecipients.workspaceId, workspaceId),
          isOneOf(signatureRecipients.clientUserId, candidateIds),
        ),
      ),
  ]);
  const envelopeRows = await db
    .select({
      id: signatureEnvelopes.id,
      provider: signatureEnvelopes.provider,
      providerEnvelopeId: signatureEnvelopes.providerEnvelopeId,
      status: signatureEnvelopes.status,
    })
    .from(signatureEnvelopes)
    .where(
      and(
        eq(signatureEnvelopes.workspaceId, workspaceId),
        or(
          isOneOf(
            signatureEnvelopes.id,
            unique([
              ...documentRows.map((row) => row.envelopeId),
              ...offerRows.map((row) => row.envelopeId),
              ...recipientRows.map((row) => row.envelopeId),
            ]),
          ),
          isOneOf(signatureEnvelopes.documentId, documentIds),
          isOneOf(signatureEnvelopes.offerId, offerIds),
        ),
      ),
    );
  const envelopeIds = envelopeRows.map((row) => row.id);
  const [evidenceRows, artifactRows] = await Promise.all([
    db
      .selectDistinct({ envelopeId: signatureEvidenceEvents.envelopeId })
      .from(signatureEvidenceEvents)
      .where(isOneOf(signatureEvidenceEvents.envelopeId, envelopeIds)),
    // A DocuSeal completion certificate belongs to the request, not to a document.
    db
      .select({ storageKey: signatureArtifacts.storageKey })
      .from(signatureArtifacts)
      .where(
        and(
          eq(signatureArtifacts.workspaceId, workspaceId),
          or(
            isOneOf(signatureArtifacts.documentId, documentIds),
            isOneOf(signatureArtifacts.envelopeId, envelopeIds),
          ),
        ),
      ),
  ]);
  const withEvidence = new Set(evidenceRows.map((row) => row.envelopeId));

  const uploads = unique(
    [
      candidate.avatarUrl,
      ...fileRows.map((row) => row.fileUrl),
      ...applicationRows.flatMap((row) => [row.resumeUrl, row.photoUrl]),
    ].map((url) => (url ? workspaceStorageKeyFromUrl(workspaceId, url) : null)),
  );
  const ownStoragePrefixes = [`workspaces/${workspaceId}/`, `mailboxes/${workspaceId}/`];
  const storageKeys = unique([
    ...(await withoutSharedImages({ workspaceId, candidateIds, keys: uploads })),
    // Resumes uploaded before files were kept per workspace.
    ...fileRows.map((row) => resumeKeyFromUrl(row.fileUrl)).filter((key) => key?.startsWith("resumes/")),
    ...[
      ...documentRows.map((row) => row.storageKey),
      ...versionRows.map((row) => row.storageKey),
      ...artifactRows.map((row) => row.storageKey),
      ...signatureRows.map((row) => row.storageKey),
      ...attachmentRows.map((row) => row.storageKey),
      ...legacyMessageRows.flatMap((row) => attachmentKeys(row.attachments)),
    ].filter((key) => ownStoragePrefixes.some((prefix) => key.startsWith(prefix))),
  ]);

  return {
    workspaceId,
    candidateId,
    candidateIds,
    applicationIds,
    interviewIds: interviewRows.map((row) => row.id),
    offerIds,
    emails,
    tasks: taskRows,
    documentIds,
    requestIds: [...documentRequestRows, ...privacyRequestRows, ...feedbackRequestRows].map((row) => row.id),
    threadIds,
    messageIds,
    legacyMessageIds: legacyMessageRows.map((row) => row.id),
    envelopes: envelopeRows.map((row) => ({ ...row, hasEvidence: withEvidence.has(row.id) })),
    storageKeys,
    onLegalHold: holdRows.length > 0,
    counts: {
      candidateFiles: fileRows.length,
      documents: documentRows.length,
      documentVersions: versionRows.length,
      legacyMessages: legacyMessageRows.length,
      mailAttachments: attachmentRows.length,
      signatureArtifacts: artifactRows.length,
      savedSignatures: signatureRows.length,
    },
  };
}

/**
 * Addresses that lead to this person and to nobody else: someone in the trash
 * can have applied again, with a new profile and the same address.
 */
async function addressesOnlyOf(input: {
  workspaceId: string;
  candidateIds: string[];
  addresses: Array<string | null>;
}): Promise<string[]> {
  const addresses = unique(input.addresses)
    .map((address) => address.trim().toLowerCase())
    // Placeholders of merged and anonymized profiles.
    .filter((address) => address.length > 0 && !address.endsWith(".invalid"));
  const others = await db
    .select({ address: sql<string>`lower(${candidates.email})` })
    .from(candidates)
    .where(
      and(
        eq(candidates.workspaceId, input.workspaceId),
        notInArray(candidates.id, input.candidateIds),
        isOneOf(sql`lower(${candidates.email})`, addresses),
      ),
    );
  const taken = new Set(others.map((row) => row.address));
  return unique(addresses).filter((address) => !taken.has(address));
}

/** An employee can apply too, and their mail as a colleague is about other people. */
async function withoutTeamAddresses(workspaceId: string, addresses: string[]): Promise<string[]> {
  const team = await db
    .select({ address: sql<string>`lower(${user.email})` })
    .from(user)
    .innerJoin(member, eq(member.userId, user.id))
    .where(and(eq(member.organizationId, workspaceId), isOneOf(sql`lower(${user.email})`, addresses)));
  return addresses.filter((address) => !team.some((colleague) => colleague.address === address));
}

/**
 * Drop the images something else shows. The application form takes the address
 * of a photo, and the company's own images are stored in the same folder.
 */
async function withoutSharedImages(input: {
  workspaceId: string;
  candidateIds: string[];
  keys: string[];
}): Promise<string[]> {
  const { workspaceId } = input;
  const kept = await Promise.all(
    input.keys.map(async (key) => {
      if (!key.startsWith(`workspaces/${workspaceId}/images/`)) return key;
      const addresses = [key, encodeURIComponent(key)];
      const [usedElsewhere] = await db
        .select({ id: organization.id })
        .from(organization)
        .where(
          and(
            eq(organization.id, workspaceId),
            or(
              mentions(organization, addresses),
              sql`exists (select 1 from ${workspaceSettings} where ${workspaceSettings.organizationId} = ${workspaceId} and ${mentions(workspaceSettings, addresses)})`,
              sql`exists (select 1 from ${jobs} where ${jobs.workspaceId} = ${workspaceId} and ${mentions(jobs, addresses)})`,
              sql`exists (select 1 from ${user} where ${mentions(user.image, addresses)})`,
              sql`exists (select 1 from ${candidates} where ${and(
                eq(candidates.workspaceId, workspaceId),
                notInArray(candidates.id, input.candidateIds),
                mentions(candidates.avatarUrl, addresses),
              )})`,
            ),
          ),
        )
        .limit(1);
      return usedElsewhere ? null : key;
    }),
  );
  return unique(kept);
}

function attachmentKeys(attachments: unknown): string[] {
  if (!Array.isArray(attachments)) return [];
  return attachments.flatMap((attachment) =>
    typeof attachment === "object" &&
    attachment !== null &&
    "storageKey" in attachment &&
    typeof attachment.storageKey === "string"
      ? [attachment.storageKey]
      : [],
  );
}

/**
 * Delete the person's files. False when one could not be deleted: stop there,
 * so the rows that name it survive and the whole thing can be retried.
 */
export async function deleteStoredFiles(person: PersonalData): Promise<boolean> {
  const results = await Promise.allSettled(person.storageKeys.map((key) => storage.delete(key)));
  return results.every((result) => result.status === "fulfilled");
}
