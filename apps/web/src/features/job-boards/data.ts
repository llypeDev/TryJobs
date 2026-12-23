import "server-only";

import { and, eq, isNull, lt, or } from "drizzle-orm";

import { decryptSecret } from "@/lib/crypto";
import { db, jobBoardSettings, organization, workspaceSettings } from "@tryjobs/db";

import {
  feedJobTakesApply,
  incompleteIndeedLocations,
  jobFeedExclusion,
  jobFeedPath,
  summarizeJobFeed,
  trackedJobUrl,
  type FeedApplyContext,
} from "@/features/job-feeds/build";
import { loadJobFeed } from "@/features/job-feeds/data";
import { JOB_POST_MEDIUM } from "@/lib/application-attribution";
import { getTryJobsPublicOrigin } from "@/lib/public-origin";
import { getPublicBoardBase } from "@/lib/public-urls";

import {
  JOB_BOARDS,
  jobBoardApplyPath,
  jobBoardApplyReady,
  jobBoardQuestionsPath,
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
  applyEnabled: false,
  applyClientId: null,
  applyHasSecret: false,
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
        const { enabled, contactEmail, companyId, accountUrl, lastReadAt, lastReadBy, applyEnabled, applyClientId } = row;
        return [
          board.id,
          {
            enabled,
            contactEmail,
            companyId,
            accountUrl,
            lastReadAt,
            lastReadBy,
            applyEnabled,
            applyClientId,
            applyHasSecret: Boolean(row.applySecretCiphertext && row.applySecretIv && row.applySecretTag),
          },
        ];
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

/**
 * The secret a site signs its applications with (Indeed Apply API secret), or
 * null when none is stored or it cannot be read with the current key.
 */
export async function getJobBoardApplySecret(workspaceId: string, board: JobBoardId): Promise<string | null> {
  const [row] = await db
    .select({
      ciphertext: jobBoardSettings.applySecretCiphertext,
      iv: jobBoardSettings.applySecretIv,
      tag: jobBoardSettings.applySecretTag,
    })
    .from(jobBoardSettings)
    .where(and(eq(jobBoardSettings.workspaceId, workspaceId), eq(jobBoardSettings.board, board)))
    .limit(1);
  if (!row?.ciphertext || !row.iv || !row.tag) return null;
  try {
    return decryptSecret({ ciphertext: row.ciphertext, iv: row.iv, tag: row.tag });
  } catch (error) {
    console.error("[job-boards] could not read the stored apply secret", { board, error });
    return null;
  }
}

/**
 * What a site's feed needs to offer "apply on the site", or null when that is
 * off for this workspace.
 */
export function jobBoardApplyContext(
  board: JobBoardDefinition,
  settings: JobBoardSettings,
  workspaceSlug: string,
): FeedApplyContext | null {
  if (!jobBoardApplyReady(board, settings)) return null;
  const origin = getTryJobsPublicOrigin().replace(/\/$/, "");
  return {
    clientId: settings.applyClientId,
    postUrl: `${origin}${jobBoardApplyPath(board.id, workspaceSlug)}`,
    questionsUrl: (job, version) => `${origin}${jobBoardQuestionsPath(board.id, workspaceSlug, job.id, version)}`,
  };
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
    // Jobs the site gets but will probably not show, and what to fill in.
    incomplete: board.format === "indeed" ? incompleteIndeedLocations(feed.jobs, feed.context.labels) : [],
    feedUrl: board.mode === "feed" ? `${origin}${jobFeedPath(base, board.id)}` : null,
    // Where the site sends applications made on it, and how many open jobs can take them.
    apply:
      board.apply && board.format
        ? {
            postUrl: `${origin}${jobBoardApplyPath(board.id, workspace.slug)}`,
            // Only jobs this site's feed lists can take applications there.
            eligible: feed.jobs.filter(
              (job) => !jobFeedExclusion(job, board.format!, feed.context.labels) && feedJobTakesApply(job, board.format!),
            ).length,
          }
        : null,
    sitemapUrl: `${origin}/sitemap.xml`,
    // Ready to paste on sites where a person posts the job.
    posts:
      board.mode === "manual"
        ? feed.jobs.map((job) => {
            const url = trackedJobUrl(feed.context.jobUrl(job.slug), board.id, JOB_POST_MEDIUM);
            return { id: job.id, title: job.title, location: job.location, url, text: jobPostText(job, feed.context, url) };
          })
        : [],
  };
}

export type JobBoardPanelData = NonNullable<Awaited<ReturnType<typeof getJobBoardPanelData>>>;
