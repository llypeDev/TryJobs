import "server-only";

import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";

import {
  activityEvents,
  db,
  documentLegalHolds,
  documentVersions,
  documents,
  emailOutbox,
  notifications,
  signatureArtifacts,
  signatureEnvelopes,
} from "@tryjobs/db";

import { OFFER_LETTER_TARGET_TYPES } from "@/lib/esign/offer-letter-targets";
import { createLogger } from "@/lib/logger";
import { storage } from "@/lib/storage";

const log = createLogger("orphan-records");

/**
 * Documents and signature requests of people who no longer exist.
 *
 * Erasing someone takes theirs along (see `personal-data-erasure.ts`). These
 * are the ones it cannot reach: what earlier versions left behind, a DocuSeal
 * request replaced by a newer one, a file or a DocuSeal event that arrived
 * during the erasure, and signed requests whose evidence expired. Nothing in
 * TryJobs shows them any more. Records younger than a day are left alone: they
 * may still be being created.
 */

/** What a document can be attached to that stops existing with the person. */
const PERSON_TARGET_TYPES = ["candidate", "application", "offer", ...OFFER_LETTER_TARGET_TYPES];

type Orphan = { id: string; workspaceId: string };

const toOrphans = (rows: unknown): Orphan[] =>
  (rows as Array<{ id: string; workspace_id: string }>).map((row) => ({ id: row.id, workspaceId: row.workspace_id }));

/** Files go first: when one cannot be deleted, its rows stay for the next run. */
async function deleteFiles(orphan: Orphan, files: Array<{ storageKey: string }>): Promise<boolean> {
  const keys = [...new Set(files.map((file) => file.storageKey))];
  const results = await Promise.allSettled(keys.map((key) => storage.delete(key)));
  const failed = results.filter((result) => result.status === "rejected").length;
  if (failed > 0) log.error({ id: orphan.id, failed }, "could not delete the files of an orphan record, will retry");
  return failed === 0;
}

/** Documents attached only to candidates, applications or offers that are gone. */
export async function purgeOrphanDocuments(limit: number): Promise<number> {
  const personTargets = sql.join(PERSON_TARGET_TYPES.map((type) => sql`${type}`), sql`, `);
  const offerTargets = sql.join(["offer", ...OFFER_LETTER_TARGET_TYPES].map((type) => sql`${type}`), sql`, `);
  const orphans = toOrphans(
    await db.execute(sql`
      select d."id", d."workspace_id"
      from "documents" d
      inner join (
        select a."document_id"
        from "document_associations" a
        left join "candidates" c on a."target_type" = 'candidate' and c."id" = a."target_id"
        left join "applications" p on a."target_type" = 'application' and p."id" = a."target_id"
        left join "offers" o on a."target_type" in (${offerTargets}) and o."id" = a."target_id"
        group by a."document_id"
        having bool_and(
          a."target_type" in (${personTargets})
          and a."target_id" is not null
          and coalesce(c."id", p."id", o."id") is null
        )
      ) lost on lost."document_id" = d."id"
      where d."created_at" < now() - interval '1 day'
        and not exists (
          select 1 from "document_legal_holds" h where h."document_id" = d."id" and h."released_at" is null
        )
      order by d."created_at"
      limit ${limit}
    `),
  );

  let purged = 0;
  for (const orphan of orphans) {
    const files = await Promise.all([
      db.select({ storageKey: documents.storageKey }).from(documents).where(eq(documents.id, orphan.id)),
      db
        .select({ storageKey: documentVersions.storageKey })
        .from(documentVersions)
        .where(eq(documentVersions.documentId, orphan.id)),
      db
        .select({ storageKey: signatureArtifacts.storageKey })
        .from(signatureArtifacts)
        .where(eq(signatureArtifacts.documentId, orphan.id)),
    ]);
    if (!(await deleteFiles(orphan, files.flat()))) continue;
    await db.transaction(async (tx) => {
      await tx.delete(signatureArtifacts).where(eq(signatureArtifacts.documentId, orphan.id));
      await tx
        .delete(activityEvents)
        .where(and(eq(activityEvents.entityType, "document"), eq(activityEvents.entityId, orphan.id)));
      await tx
        .delete(notifications)
        .where(
          and(
            eq(notifications.workspaceId, orphan.workspaceId),
            sql`${notifications.metadata}->>'documentId' = ${orphan.id}`,
          ),
        );
      await tx
        .delete(documentLegalHolds)
        .where(and(eq(documentLegalHolds.documentId, orphan.id), isNotNull(documentLegalHolds.releasedAt)));
      await tx.delete(documents).where(eq(documents.id, orphan.id));
    });
    purged += 1;
  }
  return purged;
}

/**
 * Signature requests no document and no offer points to. Evidence of a
 * signature keeps its request until it expires (see `maintenance.ts`).
 */
export async function purgeOrphanSignatureRequests(limit: number): Promise<number> {
  const orphans = toOrphans(
    await db.execute(sql`
      select e."id", e."workspace_id"
      from "signature_envelopes" e
      left join "documents" d on d."id" = e."document_id"
      left join "offers" o on o."id" = e."offer_id"
      where e."created_at" < now() - interval '1 day'
        and d."id" is null
        and o."id" is null
        and not exists (
          select 1 from "documents" d2
          where d2."workspace_id" = e."workspace_id" and d2."signature_envelope_ref_id" = e."id"
        )
        and not exists (
          select 1 from "offers" o2
          where o2."workspace_id" = e."workspace_id" and o2."signature_envelope_ref_id" = e."id"
        )
        -- Records from before the reference existed keep the provider's id.
        and not exists (
          select 1 from "documents" d3
          where d3."workspace_id" = e."workspace_id" and d3."signature_envelope_id" = e."provider_envelope_id"
        )
        and not exists (
          select 1 from "offers" o3
          where o3."workspace_id" = e."workspace_id" and o3."esign_submission_id" = e."provider_envelope_id"
        )
        and not exists (
          select 1 from "signature_evidence_events" v
          where v."workspace_id" = e."workspace_id" and v."envelope_id" = e."id"
        )
      order by e."created_at"
      limit ${limit}
    `),
  );

  let purged = 0;
  for (const orphan of orphans) {
    const files = await db
      .select({ storageKey: signatureArtifacts.storageKey })
      .from(signatureArtifacts)
      .where(eq(signatureArtifacts.envelopeId, orphan.id));
    if (!(await deleteFiles(orphan, files))) continue;
    await db.transaction(async (tx) => {
      // Invitations and notices to the signers: `native-notice:<request>:…`.
      await tx
        .delete(emailOutbox)
        .where(
          and(
            eq(emailOutbox.workspaceId, orphan.workspaceId),
            inArray(emailOutbox.kind, ["native.signature.invitation", "native.signature.notice"]),
            sql`split_part(${emailOutbox.dedupeKey}, ':', 2) = ${orphan.id}`,
          ),
        );
      await tx.delete(signatureEnvelopes).where(eq(signatureEnvelopes.id, orphan.id));
    });
    purged += 1;
  }
  return purged;
}
