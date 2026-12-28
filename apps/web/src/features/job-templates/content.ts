/**
 * What a job template keeps of a job, and how it becomes the start of a new
 * one. Client-safe.
 */
import { z } from "zod";
import type { CustomFieldValues, JobTemplate } from "@tryjobs/db";

import { sanitizeStoredValues } from "@/features/custom-fields/shared";
import {
  normalizeJobApplicationConfig,
  parseJobContentSections,
  parseKeywords,
  parseOfficePhotos,
} from "@/features/jobs/config";
import type { JobFormSeed } from "@/features/jobs/form-values";
import { JOB_SALARY_PERIODS, type JobFormValues } from "@/features/jobs/validation";
import { DEFAULT_EVALUATION_MODE, EVALUATION_MODES } from "@/lib/evaluation/mode";
import { EMPLOYMENT_TYPES, WORKPLACE_TYPES } from "@/lib/enum-labels";

/**
 * A template describes a role, so it leaves out what belongs to one opening:
 * the public address, how many people to hire, the closing date and the board.
 * The title and the department are columns of the template itself.
 */
export type JobTemplateContent = Omit<
  JobFormValues,
  "title" | "slug" | "department" | "sector" | "openings" | "validThrough" | "boardConfig"
> & { customFields: CustomFieldValues };

export function jobTemplateContent(
  values: JobFormValues,
  customFields: CustomFieldValues = {},
): JobTemplateContent {
  return {
    location: values.location,
    employmentType: values.employmentType,
    workplaceType: values.workplaceType,
    experienceLevel: values.experienceLevel,
    education: values.education,
    evaluationMode: values.evaluationMode,
    keywords: values.keywords,
    description: values.description,
    contentSections: values.contentSections,
    salaryMin: values.salaryMin,
    salaryMax: values.salaryMax,
    currency: values.currency,
    salaryPeriod: values.salaryPeriod,
    includeInJobFeeds: values.includeInJobFeeds ?? true,
    officeAddress: values.officeAddress,
    jobLocationCountry: values.jobLocationCountry,
    jobLocationRegion: values.jobLocationRegion,
    remoteEligibleCountries: values.remoteEligibleCountries,
    officePhotos: values.officePhotos,
    applicationConfig: values.applicationConfig,
    customFields,
  };
}

const text = z.string().trim().min(1).nullable().catch(null);
const amount = z.number().int().nonnegative().nullable().catch(null);

// One bad field falls back to what an empty form has; it never loses the rest.
const storedContentSchema = z.object({
  location: text,
  employmentType: z.enum(EMPLOYMENT_TYPES).catch("full_time"),
  workplaceType: z.enum(WORKPLACE_TYPES).catch("onsite"),
  experienceLevel: text,
  education: text,
  evaluationMode: z.enum(EVALUATION_MODES).catch(DEFAULT_EVALUATION_MODE),
  description: z.string().catch(""),
  salaryMin: amount,
  salaryMax: amount,
  currency: text,
  salaryPeriod: z.enum(JOB_SALARY_PERIODS).nullable().catch(null),
  includeInJobFeeds: z.boolean().catch(true),
  officeAddress: text,
  jobLocationCountry: text,
  jobLocationRegion: text,
  remoteEligibleCountries: z.array(z.string().regex(/^[A-Z]{2}$/)).catch([]),
});

/** A stored template as the start of a job form, or of a job created on the server. */
export function jobTemplateSeed(
  template: Pick<JobTemplate, "title" | "department" | "content">,
): JobFormSeed {
  const raw = (template.content && typeof template.content === "object" ? template.content : {}) as Record<
    string,
    unknown
  >;
  return {
    ...storedContentSchema.parse(raw),
    title: template.title,
    department: template.department,
    slug: "",
    sector: null,
    requirements: null,
    benefits: null,
    openings: 1,
    validThrough: null,
    boardConfig: {},
    keywords: parseKeywords(raw.keywords),
    contentSections: parseJobContentSections(raw.contentSections),
    officePhotos: parseOfficePhotos(raw.officePhotos),
    applicationConfig: normalizeJobApplicationConfig(raw.applicationConfig),
    customFields: sanitizeStoredValues(raw.customFields),
  };
}
