import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { db, jobs, organization, workspaceSettings } from "@tryjobs/db";

import { createApplication } from "@/features/applications/create-application";
import { normalizeCareerPageConfig } from "@/features/career-page/config";
import { boardApplyPrivacy } from "@/features/job-feeds/data";
import { normalizeJobApplicationConfig, type JobApplicationConfig } from "@/features/jobs/config";
import { isJobOpenForApplications } from "@/features/jobs/visibility";
import { createLogger } from "@/lib/logger";
import { storage } from "@/lib/storage";
import { createResumeStorageKey, maxResumeFileSize } from "@/lib/storage-validation";
import type { ApplicationFormValues } from "@/lib/validations/applications";

import type { JobBoardId } from "../catalog";
import type { BoardApplication } from "./payload";
import { boardApplyAnswers, type BoardApplyPrivacy } from "./questions";

const log = createLogger("job-board-apply");

/**
 * What became of an application a job site posted. Each site's route turns
 * this into the HTTP status that site documents.
 */
export type BoardApplyOutcome =
  | { status: "created"; applicationId: string }
  /** The candidate already has a live application to this job. */
  | { status: "duplicate" }
  | { status: "jobNotFound" }
  /** The job exists but is closed, expired or not published. */
  | { status: "jobClosed" }
  /** The application cannot be stored as sent (no consent, no resume where one is required). */
  | { status: "rejected"; reason: "consentRequired" | "resumeRequired" | "notAccepting" }
  /** A profile with this email is being created right now; the site should send it again. */
  | { status: "retry" };

export type BoardApplyWorkspace = {
  id: string;
  /** Language of the career site, where the job and the privacy text are read. */
  locale: string;
  privacy: BoardApplyPrivacy;
};

/** The workspace behind a public slug, with what applying on a job site needs. Null when unknown. */
export async function getBoardApplyWorkspace(workspaceSlug: string): Promise<BoardApplyWorkspace | null> {
  const [row] = await db
    .select({
      id: organization.id,
      config: workspaceSettings.careerPageConfig,
      legalConfigured: workspaceSettings.legalConfigured,
      consentCheckboxText: workspaceSettings.consentCheckboxText,
    })
    .from(organization)
    .leftJoin(workspaceSettings, eq(workspaceSettings.organizationId, organization.id))
    .where(eq(organization.slug, workspaceSlug))
    .limit(1);
  if (!row) return null;
  const locale = normalizeCareerPageConfig(row.config).language;
  return { id: row.id, locale, privacy: boardApplyPrivacy({ ...row, locale }) };
}

export type BoardApplyJob = {
  id: string;
  slug: string;
  open: boolean;
  form: JobApplicationConfig;
};

/** A job by the id sent in the feed. Null when the workspace has no such job. */
export async function getBoardApplyJob(workspaceId: string, jobId: string, now = new Date()): Promise<BoardApplyJob | null> {
  const [job] = await db
    .select({
      id: jobs.id,
      slug: jobs.slug,
      status: jobs.status,
      publishedAt: jobs.publishedAt,
      validThrough: jobs.validThrough,
      applicationConfig: jobs.applicationConfig,
    })
    .from(jobs)
    .where(and(eq(jobs.id, jobId), eq(jobs.workspaceId, workspaceId), isNull(jobs.deletedAt)))
    .limit(1);
  if (!job) return null;
  return {
    id: job.id,
    slug: job.slug,
    open: isJobOpenForApplications(job, now),
    form: normalizeJobApplicationConfig(job.applicationConfig),
  };
}

/** Store the resume a site sent, or null when it is missing, empty or over the size limit. */
async function storeResume(workspaceId: string, resume: BoardApplication["resume"]) {
  if (!resume) return null;
  // Reject by length before decoding: 4 Base64 characters carry 3 bytes.
  if (resume.base64.length > Math.ceil(maxResumeFileSize / 3) * 4 + 4) return null;
  const bytes = Buffer.from(resume.base64, "base64");
  if (bytes.byteLength === 0 || bytes.byteLength > maxResumeFileSize) return null;
  const key = createResumeStorageKey(workspaceId, resume.fileName);
  await storage.put(key, bytes, "application/octet-stream");
  return { key, fileName: resume.fileName, fileSize: bytes.byteLength };
}

/**
 * Turn an application posted by a job site into a TryJobs application, through
 * the same `createApplication` every other path uses. The application is
 * accepted first and read by a person: answers are never a reason to refuse
 * it. What can refuse it is what TryJobs cannot store honestly: a closed job,
 * a second live application, missing consent or a missing required resume.
 */
export async function receiveBoardApplication(input: {
  workspace: BoardApplyWorkspace;
  board: JobBoardId;
  job: BoardApplyJob;
  application: BoardApplication;
  /** Address the request came from, kept with the consent when the site sends none. */
  requestIp: string | null;
}): Promise<BoardApplyOutcome> {
  const { workspace, job, application } = input;
  if (!job.open) return { status: "jobClosed" };

  const { answers, privacyAccepted } = boardApplyAnswers(job.form, workspace.privacy, application.answers);
  const values: ApplicationFormValues = {
    firstName: application.firstName,
    lastName: application.lastName,
    email: application.email,
    phone: application.phone ?? undefined,
    coverLetter: application.coverLetter ?? undefined,
    educationEntries: [],
    experienceEntries: [],
    questionAnswers: answers,
  };

  let resume = await storeResume(workspace.id, application.resume);
  const create = (withResume: typeof resume) =>
    createApplication({
      workspaceId: workspace.id,
      jobId: job.id,
      channel: "job_board",
      source: input.board,
      candidate: { kind: "profile", values },
      submission: {
        coverLetter: application.coverLetter,
        questionAnswers: answers,
        resume: withResume,
        consent: {
          // Without legal pages the notice is shown and applying counts as agreeing to it.
          given: workspace.privacy.consentRequired ? privacyAccepted : true,
          ipAddress: application.ipAddress ?? input.requestIp,
          userAgent: application.userAgent,
          locale: workspace.locale,
        },
      },
      locale: workspace.locale,
    });

  const discard = async () => {
    if (resume) await storage.delete(resume.key).catch(() => undefined);
    resume = null;
  };

  try {
    let outcome = await create(resume);
    if (!outcome.ok && outcome.code === "resumeInvalid") {
      // A file TryJobs cannot keep as a resume is no reason to lose the candidate.
      await discard();
      outcome = await create(null);
    }
    if (outcome.ok) {
      log.info(
        { board: input.board, applicationId: outcome.application.id, externalId: application.externalId },
        "application received from a job site",
      );
      return { status: "created", applicationId: outcome.application.id };
    }
    await discard();
    switch (outcome.code) {
      case "alreadyApplied":
      case "candidateNotFound":
        return { status: "duplicate" };
      case "jobNotFound":
        return { status: "jobNotFound" };
      case "jobNotOpen":
        return { status: "jobClosed" };
      case "candidateBeingCreated":
        return { status: "retry" };
      case "consentRequired":
      case "resumeRequired":
      case "notAccepting":
        return { status: "rejected", reason: outcome.code };
      case "resumeInvalid":
        return { status: "rejected", reason: "resumeRequired" };
    }
  } catch (error) {
    await discard();
    throw error;
  }
}
