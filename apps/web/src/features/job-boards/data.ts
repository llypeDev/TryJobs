import "server-only";

import { eq, isNull, lt, or } from "drizzle-orm";

import { db, jobBoardSettings, organization, workspaceSettings } from "@tryjobs/db";

import { jobFeedPath, summarizeJobFeed, trackedJobUrl } from "@/features/job-feeds/build";
import { loadJobFeed } from "@/features/job-feeds/data";
import { getTryJobsPublicOrigin } from "@/lib/public-origin";
import { getPublicBoardBase } from "@/lib/public-urls";

import {
  JOB_BOARDS,
  type JobBoardDefinition,
  type JobBoardId,
  type JobBoardSettings,
} from "./catalog";
import { jobPostText } from "./post-text";

type Executor = Pick<typeof db, "select" | "insert">;

const EMPTY: JobBoardSettings = {
  enabled: false,
  contactEmail: null,
  companyId: null,
  accountUrl: null,
  lastReadAt: null,
  lastReadBy: null,
};

/**
 * Every job board's settings. LinkedIn was configured with the generic feed in
 * 0.7.0, so until it has its own row it keeps those values and its feed
 * address keeps answering.
 */
export async function getJobBoardSettings(
  workspaceId: string,
  executor: Executor = db,
): Promise<Record<JobBoardId, JobBoardSettings>> {
  const [rows, [legacy]] = await Promise.all([
    executor.select().from(jobBoardSettings).where(eq(jobBoardSettings.workspaceId, workspaceId)),
    executor
      .select({
        enabled: workspaceSettings.jobFeedsEnabled,
        contactEmail: workspaceSettings.jobFeedContactEmail,
        companyId: workspaceSettings.jobFeedLinkedinCompanyId,
      })
      .from(workspaceSettings)
      .where(eq(workspaceSettings.organizationId, workspaceId))
      .limit(1),
  ]);
  const stored = new Map(rows.map((row) => [row.board, row]));
  return Object.fromEntries(
    JOB_BOARDS.map((board) => {
      const row = stored.get(board.id);
      if (row) {
        const { enabled, contactEmail, companyId, accountUrl, lastReadAt, lastReadBy } = row;
        return [board.id, { enabled, contactEmail, companyId, accountUrl, lastReadAt, lastReadBy }];
      }
      const fromLegacy =
        board.id === "linkedin"
          ? { enabled: Boolean(legacy?.enabled), companyId: legacy?.companyId ?? null }
          : {};
      return [board.id, { ...EMPTY, contactEmail: legacy?.contactEmail ?? null, ...fromLegacy }];
    }),
  ) as Record<JobBoardId, JobBoardSettings>;
}

/**
 * Give LinkedIn its own row with the values it has now, so a later change to
 * the generic feed no longer turns LinkedIn on or off.
 */
export async function detachLinkedInFromGenericFeed(workspaceId: string, executor: Executor): Promise<void> {
  const { linkedin } = await getJobBoardSettings(workspaceId, executor);
  await executor
    .insert(jobBoardSettings)
    .values({
      workspaceId,
      board: "linkedin",
      enabled: linkedin.enabled,
      contactEmail: linkedin.contactEmail,
      companyId: linkedin.companyId,
    })
    .onConflictDoNothing();
}

/** Sites poll often; one write every few minutes is enough to say "last read". */
const READ_RECORD_INTERVAL_MS = 5 * 60_000;

/** Remember that a site fetched its feed. Never fails the feed itself. */
export async function recordJobBoardRead(
  workspaceId: string,
  board: JobBoardId,
  settings: JobBoardSettings,
  reader: string,
  now = new Date(),
): Promise<void> {
  if (settings.lastReadAt && now.getTime() - settings.lastReadAt.getTime() < READ_RECORD_INTERVAL_MS) return;
  try {
    const read = { lastReadAt: now, lastReadBy: reader };
    await db
      .insert(jobBoardSettings)
      .values({
        workspaceId,
        board,
        enabled: settings.enabled,
        contactEmail: settings.contactEmail,
        companyId: settings.companyId,
        ...read,
      })
      .onConflictDoUpdate({
        target: [jobBoardSettings.workspaceId, jobBoardSettings.board],
        set: read,
        setWhere: or(
          isNull(jobBoardSettings.lastReadAt),
          lt(jobBoardSettings.lastReadAt, new Date(now.getTime() - READ_RECORD_INTERVAL_MS)),
        ),
      });
  } catch (error) {
    console.error("[job-boards] could not record the feed read", { board, error });
  }
}

/** Everything one site's settings page shows. Null when the workspace is unknown. */
export async function getJobBoardPanelData(workspaceId: string, board: JobBoardDefinition) {
  const [workspace] = await db
    .select({ slug: organization.slug })
    .from(organization)
    .where(eq(organization.id, workspaceId))
    .limit(1);
  if (!workspace) return null;
  const [feed, base, all] = await Promise.all([
    loadJobFeed(workspace.slug),
    getPublicBoardBase(workspace.slug),
    getJobBoardSettings(workspaceId),
  ]);
  if (!feed) return null;
  const origin = getTryJobsPublicOrigin().replace(/\/$/, "");
  const summary = board.format
    ? summarizeJobFeed(board.format, feed.jobs, feed.context.labels)
    : { included: feed.jobs.length, excluded: [] };
  return {
    settings: all[board.id],
    openJobs: feed.jobs.length,
    included: summary.included,
    excluded: summary.excluded,
    feedUrl: board.mode === "feed" ? `${origin}${jobFeedPath(base, board.id)}` : null,
    sitemapUrl: `${origin}/sitemap.xml`,
    // Ready to paste on sites where a person posts the job.
    posts:
      board.mode === "manual"
        ? feed.jobs.map((job) => {
            const url = trackedJobUrl(feed.context.jobUrl(job.slug), board.id);
            return { id: job.id, title: job.title, location: job.location, url, text: jobPostText(job, feed.context, url) };
          })
        : [],
  };
}

export type JobBoardPanelData = NonNullable<Awaited<ReturnType<typeof getJobBoardPanelData>>>;
