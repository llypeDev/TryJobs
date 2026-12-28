/**
 * Client-safe rules of the job template library: limits, the shapes screens
 * pass around and the suggestion of a template for a job title. No server
 * imports.
 */
import type { StageKind } from "@tryjobs/db/stage-kind";

import { departmentKey } from "@/features/jobs/department";

import { jobTitleKey } from "./title";

export const MAX_TEMPLATE_NAME = 200;
export const MAX_TEMPLATE_TITLE = 200;
export const MAX_ROLE_CODE = 40;
export const MAX_TEMPLATE_STAGES = 20;

/** One stage of a template's own pipeline, in board order. */
export type JobTemplateStage = { name: string; kind: StageKind; color: string };

/** What a picker needs to list, search and suggest a template. */
export type JobTemplateOption = {
  id: string;
  name: string;
  title: string;
  roleCode: string | null;
  department: string | null;
};

/** Stable codes for template failures; `jobs.templates.errors.<code>` has the text. */
export const JOB_TEMPLATE_ERROR_CODES = [
  "notPermitted",
  "templateNotFound",
  "jobNotFound",
  "jobConfidential",
  "nameRequired",
  "nameTaken",
  "invalidTemplate",
  "stagesInvalid",
  "scopeDepartment",
  "invalidInput",
] as const;

export type JobTemplateErrorCode = (typeof JOB_TEMPLATE_ERROR_CODES)[number];

/**
 * The template to offer for a job title, or null. A match on the template's
 * name wins over one on its title, and a template of the job's own department
 * wins over the others. Equally good matches suggest none: the person chooses.
 */
export function suggestJobTemplate<T extends JobTemplateOption>(
  templates: readonly T[],
  input: { title: string | null | undefined; department?: string | null },
): T | null {
  const wanted = jobTitleKey(input.title);
  if (!wanted) return null;
  const department = departmentKey(input.department);
  const narrow = (matches: T[]): T | null => {
    if (matches.length === 1) return matches[0]!;
    if (matches.length === 0 || !department) return null;
    const own = matches.filter((entry) => departmentKey(entry.department) === department);
    return own.length === 1 ? own[0]! : null;
  };
  // "Cashier" and "Cashier (new store)" share a title; the plain name is the usual one.
  const byName = templates.filter((entry) => jobTitleKey(entry.name) === wanted);
  const byTitle = templates.filter((entry) => jobTitleKey(entry.title) === wanted);
  return narrow(byName) ?? narrow(byTitle);
}
