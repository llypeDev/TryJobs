/**
 * Sample data is clearly synthetic on purpose. Candidate emails use a reserved
 * `.invalid` domain (RFC 2606), which can never receive mail. Sample rows
 * are tracked separately so they can be removed safely.
 */
export const SAMPLE_EMAIL_DOMAIN = "careers.example";
const LEGACY_SAMPLE_EMAIL_DOMAIN = "sample.invalid";

/** Titles of older sample batches, still recognized when removing them. */
export const SAMPLE_TITLE_PREFIX = "Sample ·";
const LEGACY_SAMPLE_JOB_TITLE = "Senior Product Engineer";
export const SAMPLE_JOB_TITLE = "Engenheiro(a) de Produto Sênior";

export function isSampleJobTitle(title: string): boolean {
  return (
    title === SAMPLE_JOB_TITLE ||
    title === LEGACY_SAMPLE_JOB_TITLE ||
    title.startsWith(SAMPLE_TITLE_PREFIX)
  );
}
export const SAMPLE_JOB_SLUG_BASE = "exemplo-engenharia-de-produto-senior";
export const SAMPLE_SOURCE = "Referral";

/** Entity types written by a sample batch, in the order removal must respect. */
export const SAMPLE_ENTITY_TYPES = [
  "job",
  "job_stage",
  "candidate",
  "application",
  "application_stage_history",
  "candidate_note",
  "candidate_file",
  "candidate_evaluation",
  "interview",
] as const;

export type SampleEntityType = (typeof SAMPLE_ENTITY_TYPES)[number];

export function isSampleEmailAddress(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@").at(-1);
  return domain === SAMPLE_EMAIL_DOMAIN || domain === LEGACY_SAMPLE_EMAIL_DOMAIN;
}
