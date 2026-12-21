import { and, eq, gte, isNull, lte, or } from "drizzle-orm";

import { jobs } from "@tryjobs/db";

/**
 * Conditions a job must meet to be reachable by the public: open, not
 * trashed, already published and not past its closing date. Null dates
 * preserve legacy open jobs that predate publication scheduling.
 *
 * This is the rule for opening one job by its own address and for applying to
 * it. Anything that lists jobs uses {@link publicJobListingConditions}, which
 * also leaves confidential jobs out.
 *
 * Kept in its own module, free of server-only dependencies, so services can
 * import it without loading the whole jobs data layer.
 */
export function publicJobVisibilityConditions(now = new Date()) {
  return and(
    eq(jobs.status, "open"),
    isNull(jobs.deletedAt),
    or(isNull(jobs.publishedAt), lte(jobs.publishedAt, now)),
    or(isNull(jobs.validThrough), gte(jobs.validThrough, now)),
  );
}

/**
 * Conditions a job must meet to be listed publicly: the career page, the
 * sitemap, the job feeds and job sites, the candidate portal's list and
 * publishable API keys. A confidential job is reachable by its own address but
 * is never listed.
 */
export function publicJobListingConditions(now = new Date()) {
  return and(publicJobVisibilityConditions(now), eq(jobs.confidential, false));
}

/**
 * The same rule as `publicJobVisibilityConditions`, for a job row already in
 * memory: open, already published and not past its closing date.
 */
export function isJobOpenForApplications(
  job: {
    status: string;
    publishedAt: Date | null;
    validThrough: Date | null;
  },
  now = new Date(),
): boolean {
  return (
    job.status === "open" &&
    (!job.publishedAt || job.publishedAt.getTime() <= now.getTime()) &&
    (!job.validThrough || job.validThrough.getTime() >= now.getTime())
  );
}
