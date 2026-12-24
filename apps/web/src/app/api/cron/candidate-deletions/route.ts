import { randomUUID } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { db, dsarRequests } from "@tryjobs/db";
import { and, eq } from "drizzle-orm";
import { permanentlyDeleteCandidate } from "@/features/candidates/data";
import {
  claimDueCandidateDeletionJobs,
  markCandidateDeletionBlocked,
  markCandidateDeletionCompleted,
  markCandidateDeletionFailed,
} from "@/features/candidates/deletion-jobs";
import { authorizeCron } from "@/server/cron-auth";
import { startCronRun } from "@/server/cron-runs";
import { dsarNote } from "@/features/privacy/dsar-note";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CRON_KEY = "candidate-deletions";
const BATCH_SIZE = 25;
/**
 * Stop starting new people after this long: erasing one takes a few seconds on
 * a large database. Well inside the scheduler's 120 s fetch timeout.
 */
const TIME_BUDGET_MS = 60_000;

/** Retries candidate erasures that outlived the original request/process. */
export async function POST(request: NextRequest) {
  const auth = await authorizeCron(request, CRON_KEY);
  if (!auth.ok) return auth.response;
  const run = startCronRun(CRON_KEY);
  const workerId = `${CRON_KEY}:${randomUUID()}`;
  const deadline = Date.now() + TIME_BUDGET_MS;

  try {
    let claimed = 0;
    let succeeded = 0;
    let failed = 0;
    let blocked = 0;

    while (claimed < BATCH_SIZE && Date.now() < deadline) {
      // One at a time: what this run has no time for stays free for the next.
      const [job] = await claimDueCandidateDeletionJobs({ workerId, limit: 1 });
      if (!job) break;
      claimed += 1;
      if (!job.candidateId) {
        await markCandidateDeletionCompleted(job.id, undefined, workerId);
        succeeded += 1;
        continue;
      }

      const result = await permanentlyDeleteCandidate(
        job.candidateId,
        job.requestedBy ?? "system",
        job.workspaceId,
      );
      if (result.ok) {
        await markCandidateDeletionCompleted(job.id, result.stats, workerId);
        succeeded += 1;
      } else if ("legalHold" in result && result.legalHold) {
        await markCandidateDeletionBlocked(job.id, result.error, workerId);
        if (job.requestId) {
          await db
            .update(dsarRequests)
            .set({
              status: "blocked",
              blockedReason: result.error,
              blockedBy: job.requestedBy ?? "system",
              blockedAt: new Date(),
              reviewDueAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
              notes: dsarNote("erasureBlocked", { reason: result.error }),
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(dsarRequests.id, job.requestId),
                eq(dsarRequests.workspaceId, job.workspaceId),
              ),
            );
        }
        blocked += 1;
      } else {
        await markCandidateDeletionFailed(job.id, result.error, workerId);
        failed += 1;
      }
    }

    const counters = { claimed, succeeded, failed, blocked };
    await run.finish(failed > 0 ? "failed" : "succeeded", counters);
    return NextResponse.json({ ok: true, ...counters });
  } catch (error) {
    await run.finish("failed", {}, error);
    throw error;
  } finally {
    await auth.release();
  }
}
