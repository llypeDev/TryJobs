import sanitizeHtml from "sanitize-html";

import { composeFeedDescription, type FeedJob, type JobFeedContext } from "@/features/job-feeds/build";

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

/** Job HTML as plain text a form field accepts: lists become dashes, blocks become lines. */
export function htmlToPostText(html: string): string {
  const withBreaks = html
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h[1-6]|ul|ol|div)>/gi, "\n\n");
  return sanitizeHtml(withBreaks, { allowedTags: [], allowedAttributes: {} })
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * The job as a person pastes it on a site that takes no feed: title, place,
 * pay when the career page shows it, the description and the tracked link.
 */
export function jobPostText(
  job: FeedJob,
  context: Pick<JobFeedContext, "labels" | "compensation">,
  url: string,
): string {
  return [
    [job.title, job.location?.trim(), context.compensation(job)].filter(Boolean).join("\n"),
    htmlToPostText(composeFeedDescription(job, context.labels)),
    url,
  ]
    .filter(Boolean)
    .join("\n\n");
}
