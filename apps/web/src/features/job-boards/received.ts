import "server-only";

import { and, eq, gte, isNull, max, sql } from "drizzle-orm";

import { applications, candidates, db, jobs } from "@tryjobs/db";

import { applicationOriginSql } from "@/features/applications/origin-sql";
import { actorHasPermission, jobScopeSql } from "@/features/search/scope";
import { resolveSearchActor } from "@/features/search/workspace-search";
import { arrivedThroughIntegration, readApplicationOrigin } from "@/lib/application-attribution";

import { getJobBoard, RECEIVED_WINDOW_DAYS, type JobBoardId } from "./catalog";

export type ReceivedApplications = {
  /** Came through the integration: the feed, a link prepared for the site, or sent by the site. */
  integration: number;
  /** Name the same source but came another way, such as a link someone shared. */
  other: number;
  /** When the last one came through the integration. */
  lastAt: Date | null;
};

export const NO_APPLICATIONS: ReceivedApplications = { integration: 0, other: 0, lastAt: null };

/** The generic feed's page (Settings → Integrations → Other job sites), next to the board ids. */
export const OTHER_JOB_SITES = "job-feeds";

/**
 * What each integration brought in the last `RECEIVED_WINDOW_DAYS` days, by the
 * slug of its page. It counts what the candidates list shows this person: live
 * jobs in their scope and candidates that are not in the trash. Null when they
 * may not see candidates.
 */
export async function getReceivedApplications(
  board?: JobBoardId,
): Promise<Map<string, ReceivedApplications> | null> {
  const actor = await resolveSearchActor();
  if (!actorHasPermission(actor, "candidates:view")) return null;
  const since = new Date(Date.now() - RECEIVED_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({
      source: applications.source,
      storedOrigin: applicationOriginSql,
      count: sql<number>`count(*)::int`,
      lastAt: max(applications.appliedAt),
    })
    .from(applications)
    .innerJoin(
      jobs,
      and(eq(jobs.id, applications.jobId), eq(jobs.workspaceId, actor.workspaceId), isNull(jobs.deletedAt)),
    )
    .innerJoin(candidates, and(eq(candidates.id, applications.candidateId), isNull(candidates.deletedAt)))
    .where(
      and(
        eq(applications.workspaceId, actor.workspaceId),
        gte(applications.appliedAt, since),
        board ? eq(applications.source, board) : undefined,
        jobScopeSql(actor),
      ),
    )
    .groupBy(applications.source, applicationOriginSql);

  const received = new Map<string, ReceivedApplications>();
  for (const { source, storedOrigin, count, lastAt } of rows) {
    const { arrival } = readApplicationOrigin(storedOrigin);
    const known = source ? getJobBoard(source) : undefined;
    // A source outside the catalog counts only when its link came from the generic feed.
    if (!known && arrival !== "job_feed") continue;
    const slug = known?.id ?? OTHER_JOB_SITES;
    const total = received.get(slug) ?? { ...NO_APPLICATIONS };
    if (arrivedThroughIntegration(arrival)) {
      total.integration += count;
      if (lastAt && (!total.lastAt || lastAt > total.lastAt)) total.lastAt = lastAt;
    } else {
      total.other += count;
    }
    received.set(slug, total);
  }
  return received;
}
