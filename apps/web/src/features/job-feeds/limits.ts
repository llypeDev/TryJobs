import type { JobFeedFormat } from "./build";

/** Sites that reject shorter descriptions, in readable characters. Safe to import in the browser. */
export const MIN_DESCRIPTION_LENGTH: Partial<Record<JobFeedFormat, number>> = {
  linkedin: 100,
  talent: 50,
};
