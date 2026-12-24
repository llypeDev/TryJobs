import { NextResponse, type NextRequest } from "next/server";

import {
  purgeOrphanDocuments,
  purgeOrphanSignatureRequests,
} from "@/features/candidates/orphan-records";
import {
  anonymizeCandidateForRetention,
  findDueCandidatesForRetention,
  findUnfinishedAnonymizations,
  finishAnonymization,
} from "@/features/candidates/retention";
import { deleteExpiredIdempotencyKeys } from "@/server/api/idempotency";
import { authorizeCron } from "@/server/cron-auth";
import { pruneDomainEventOutbox } from "@/server/events/outbox";
import { db } from "@tryjobs/db";
import { sql } from "drizzle-orm";
import { startCronRun } from "@/server/cron-runs";
import { purgeExpiredSignatureDataGlobally } from "@/lib/esign/maintenance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CRON_KEY = "retention-enforcement";
const BATCH_SIZE = 25;
/**
 * Stop starting new people after this long. Erasing one reads whole tables,
 * which takes a few seconds on a large database, and the next run goes on from
 * there. Well inside the scheduler's 120 s fetch timeout for this job.
 */
const TIME_BUDGET_MS = 30_000;

export async function POST(request: NextRequest) {
  const auth = await authorizeCron(request, CRON_KEY);
  if (!auth.ok) return auth.response;
  const run = startCronRun(CRON_KEY);
  const deadline = Date.now() + TIME_BUDGET_MS;
  try {
    const domainEventsPruned = await pruneDomainEventOutbox();
    const idempotencyKeysPruned = await deleteExpiredIdempotencyKeys();
    const auditLogsPruned = await pruneExpiredAuditLogs();
    const signatureDataPruned = await purgeExpiredSignatureDataGlobally();
    const due = await findDueCandidatesForRetention(BATCH_SIZE);
    let anonymized = 0;
    let finished = 0;
    let skipped = 0;
    let failed = 0;
    for (const candidate of due) {
      if (Date.now() >= deadline) break;
      const outcome = await anonymizeCandidateForRetention(
        candidate.id,
        candidate.workspaceId,
        candidate.thresholdMonths,
      );
      if (outcome === "anonymized") anonymized += 1;
      else if (outcome === "failed") failed += 1;
      else skipped += 1;
    }
    // People an earlier version anonymized only in part.
    const unfinished = await findUnfinishedAnonymizations(BATCH_SIZE);
    for (const candidate of unfinished) {
      if (Date.now() >= deadline) break;
      const outcome = await finishAnonymization(candidate.id, candidate.workspaceId);
      if (outcome === "anonymized") finished += 1;
      else if (outcome === "failed") failed += 1;
      else skipped += 1;
    }
    const orphanDocumentsPurged = await purgeOrphanDocuments(BATCH_SIZE);
    const orphanSignatureRequestsPurged = await purgeOrphanSignatureRequests(BATCH_SIZE);
    const counters = {
      due: due.length,
      anonymized,
      unfinished: unfinished.length,
      finished,
      skipped,
      failed,
      orphanDocumentsPurged,
      orphanSignatureRequestsPurged,
      domainEventsPruned,
      idempotencyKeysPruned,
      auditLogsPruned,
      signatureDataPruned,
    };
    await run.finish("succeeded", counters);
    return NextResponse.json({ ok: true, ...counters });
  } catch (error) {
    await run.finish("failed", {}, error);
    throw error;
  } finally {
    await auth.release();
  }
}

async function pruneExpiredAuditLogs() {
  // Never delete the most recent 12 months, even if a bad setting reaches the
  // database. Critical entries are retained for the configured window too;
  // they are compliance evidence, not operational noise.
  const result = await db.execute(sql`
    delete from "audit_logs" a
    using "workspace_settings" s
    where a."workspace_id" = s."organization_id"
      and a."created_at" < now() - (greatest(s."audit_log_retention_months", 12)::text || ' months')::interval
    returning a."id"
  `);
  return result.length;
}
