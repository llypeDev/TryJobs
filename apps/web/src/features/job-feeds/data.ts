import "server-only";

import { and, desc, eq } from "drizzle-orm";

import { db, jobRequisitions, jobs, organization, workspaceSettings } from "@tryjobs/db";

import { resolveApplicationConsentText } from "@/features/applications/consent";
import { normalizeCareerPageConfig } from "@/features/career-page/config";
import { formatCompensation } from "@/features/career-page/job/jobMeta";
import {
  boardApplyBlocker,
  boardApplyQuestionsVersion,
  boardFieldMode,
  type BoardApplyPrivacy,
} from "@/features/job-boards/apply/questions";
import { normalizeJobApplicationConfig } from "@/features/jobs/config";
import { publicJobListingConditions } from "@/features/jobs/visibility";
import { renderedContentSections } from "@/features/jobs/serialize";
import { requisitionReference } from "@/features/requisitions/shared";
import { translatorFor } from "@/i18n/translator";
import { getTryJobsPublicOrigin } from "@/lib/public-origin";
import { getPublicBoardBase, getPublicBoardLinks } from "@/lib/public-urls";

import { jobFeedPath, summarizeJobFeed, type FeedJob, type JobFeedContext } from "./build";

export type JobFeedSettings = {
  enabled: boolean;
  contactEmail: string | null;
};

/** The workspace's generic job feed settings (off when never set). */
export async function getJobFeedSettings(workspaceId: string): Promise<JobFeedSettings> {
  const [row] = await db
    .select({
      enabled: workspaceSettings.jobFeedsEnabled,
      contactEmail: workspaceSettings.jobFeedContactEmail,
    })
    .from(workspaceSettings)
    .where(eq(workspaceSettings.organizationId, workspaceId))
    .limit(1);
  return {
    enabled: Boolean(row?.enabled),
    contactEmail: row?.contactEmail ?? null,
  };
}

/**
 * The privacy text shown where candidates apply on a job site, in the career
 * site's language: the workspace's consent box when it has legal pages, the
 * default notice otherwise. The same text is recorded as the consent.
 */
export function boardApplyPrivacy(input: {
  legalConfigured: boolean | null | undefined;
  consentCheckboxText: string | null | undefined;
  locale: string | null | undefined;
}): BoardApplyPrivacy {
  const t = translatorFor(input.locale, "features.applications.applyForm.questions");
  return {
    consentRequired: input.legalConfigured === true,
    text: resolveApplicationConsentText(input),
    agreeLabel: t("agree"),
    disagreeLabel: t("disagree"),
  };
}

function toFeedJob(
  row: typeof jobs.$inferSelect,
  requisitionNumber: number | null,
  privacy: BoardApplyPrivacy,
): FeedJob {
  const strings = (value: unknown) =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  const form = normalizeJobApplicationConfig(row.applicationConfig);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    requirements: row.requirements,
    benefits: row.benefits,
    sections: renderedContentSections(row).map((section) => ({ title: section.title ?? null, body: section.body })),
    department: row.department,
    sector: row.sector,
    location: row.location,
    employmentType: row.employmentType,
    workplaceType: row.workplaceType,
    experienceLevel: row.experienceLevel,
    education: row.education,
    keywords: strings(row.keywords),
    salaryMin: row.salaryMin,
    salaryMax: row.salaryMax,
    currency: row.currency,
    salaryPeriod: row.salaryPeriod,
    jobLocationCountry: row.jobLocationCountry,
    jobLocationRegion: row.jobLocationRegion,
    remoteEligibleCountries: strings(row.remoteEligibleCountries),
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    validThrough: row.validThrough,
    includeInJobFeeds: row.includeInJobFeeds,
    requisitionReference: requisitionNumber == null ? null : requisitionReference(requisitionNumber),
    apply: boardApplyBlocker(form)
      ? null
      : {
          phone: boardFieldMode(form.sections.personal.phone.visibility),
          coverLetter: boardFieldMode(form.sections.details.coverLetter.visibility),
          resume: boardFieldMode(form.sections.profile.resume.visibility),
          questionsVersion: boardApplyQuestionsVersion(form, privacy),
        },
  };
}

export type LoadedJobFeed = {
  workspace: { id: string; slug: string; name: string };
  /** The generic feed's settings. Each job board has its own (`job-boards`). */
  settings: JobFeedSettings;
  jobs: FeedJob[];
  /** Newest change among the listed jobs and the settings, for Last-Modified. */
  lastModified: Date | null;
  /** Everything a builder needs except the `utm_source` and the clock. */
  context: Omit<JobFeedContext, "utmSource" | "now">;
};

/**
 * The open jobs a workspace's feeds may list, with the career site's language
 * and links. Jobs follow the public board's visibility rule (open, published,
 * not expired, not trashed). Returns null when the workspace is unknown.
 */
export async function loadJobFeed(workspaceSlug: string): Promise<LoadedJobFeed | null> {
  const [workspace] = await db
    .select({
      id: organization.id,
      slug: organization.slug,
      name: organization.name,
      config: workspaceSettings.careerPageConfig,
      settingsUpdatedAt: workspaceSettings.updatedAt,
      enabled: workspaceSettings.jobFeedsEnabled,
      contactEmail: workspaceSettings.jobFeedContactEmail,
      legalConfigured: workspaceSettings.legalConfigured,
      consentCheckboxText: workspaceSettings.consentCheckboxText,
    })
    .from(organization)
    .leftJoin(workspaceSettings, eq(workspaceSettings.organizationId, organization.id))
    .where(eq(organization.slug, workspaceSlug))
    .limit(1);
  if (!workspace) return null;

  const [rows, links] = await Promise.all([
    db
      .select({ job: jobs, requisitionNumber: jobRequisitions.number })
      .from(jobs)
      .leftJoin(jobRequisitions, eq(jobRequisitions.id, jobs.requisitionId))
      .where(and(eq(jobs.workspaceId, workspace.id), publicJobListingConditions()))
      .orderBy(desc(jobs.publishedAt), desc(jobs.createdAt)),
    getPublicBoardLinks(workspace.slug),
  ]);

  const locale = normalizeCareerPageConfig(workspace.config).language;
  const tBody = translatorFor(locale, "features.careerPage.jobOverviewBody");
  const tMeta = translatorFor(locale, "labels.careerPage.jobMeta");
  const settings: JobFeedSettings = {
    enabled: Boolean(workspace.enabled),
    contactEmail: workspace.contactEmail ?? null,
  };
  const privacy = boardApplyPrivacy({ ...workspace, locale });
  const feedJobs = rows.map((row) => toFeedJob(row.job, row.requisitionNumber, privacy));
  const lastModified = rows.reduce<Date | null>(
    (latest, row) => (!latest || row.job.updatedAt > latest ? row.job.updatedAt : latest),
    workspace.settingsUpdatedAt ?? null,
  );

  return {
    workspace: { id: workspace.id, slug: workspace.slug, name: workspace.name },
    settings,
    jobs: feedJobs,
    lastModified,
    context: {
      companyName: workspace.name,
      boardUrl: links.boardUrl,
      jobUrl: links.jobUrl,
      contactEmail: settings.contactEmail,
      linkedinCompanyId: null,
      publisherUrl: getTryJobsPublicOrigin().replace(/\/$/, ""),
      labels: { requirements: tBody("requirements"), benefits: tBody("benefits") },
      compensation: (job) => formatCompensation(job, locale, tMeta),
    },
  };
}

/**
 * What the "Other job sites" panel shows: the generic feed's URL, how many open
 * jobs it lists and which are left out, and why.
 */
export async function getJobFeedsPanelData(workspaceId: string) {
  const [workspace] = await db
    .select({ slug: organization.slug })
    .from(organization)
    .where(eq(organization.id, workspaceId))
    .limit(1);
  if (!workspace) return null;
  const [feed, base] = await Promise.all([
    loadJobFeed(workspace.slug),
    getPublicBoardBase(workspace.slug),
  ]);
  if (!feed) return null;
  const origin = getTryJobsPublicOrigin().replace(/\/$/, "");
  const url = `${origin}${jobFeedPath(base, "jobs")}`;
  return {
    settings: feed.settings,
    url,
    exampleSourceUrl: `${url}?source=my-job-site`,
    openJobs: feed.jobs.length,
    ...summarizeJobFeed("generic", feed.jobs, feed.context.labels),
  };
}
