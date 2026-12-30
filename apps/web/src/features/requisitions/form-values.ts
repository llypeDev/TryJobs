/**
 * What the requisition form holds, and how a job template fills it in.
 * Client-safe and pure.
 */
import type { JobFormSeed } from "@/features/jobs/form-values";
import type { OrgUnitOption } from "@/features/org-chart/job-unit";

import {
  REQUISITION_EMPLOYMENT_TYPES,
  REQUISITION_REASONS,
  REQUISITION_WORKPLACE_TYPES,
} from "./shared";

export type RequisitionFormValues = {
  title: string;
  department: string;
  location: string;
  region: string;
  employmentType: (typeof REQUISITION_EMPLOYMENT_TYPES)[number];
  workplaceType: (typeof REQUISITION_WORKPLACE_TYPES)[number];
  openings: string;
  salaryMin: string;
  salaryMax: string;
  currency: string;
  salaryPeriod: string;
  targetStartDate: string;
  reason: (typeof REQUISITION_REASONS)[number];
  justification: string;
  hiringManagerId: string;
  /** Where the opening is on the org chart. */
  orgUnit: OrgUnitOption | null;
};

export const EMPTY_REQUISITION_FORM: RequisitionFormValues = {
  title: "",
  department: "",
  location: "",
  region: "",
  employmentType: "full_time",
  workplaceType: "onsite",
  openings: "1",
  salaryMin: "",
  salaryMax: "",
  currency: "",
  salaryPeriod: "",
  targetStartDate: "",
  reason: "new_role",
  justification: "",
  hiringManagerId: "",
  orgUnit: null,
};

/** The fields of the form a job template has an answer for. The others belong to one opening. */
export type RequisitionTemplateFields = Pick<
  RequisitionFormValues,
  | "title"
  | "department"
  | "location"
  | "region"
  | "employmentType"
  | "workplaceType"
  | "salaryMin"
  | "salaryMax"
  | "currency"
  | "salaryPeriod"
>;

/** A job template as the requisition form uses it. */
export type RequisitionTemplate = {
  id: string;
  name: string;
  fields: RequisitionTemplateFields;
  /** What candidates will read, as sanitized HTML, to check before asking for the headcount. */
  preview: Array<{ title: string | null; html: string }>;
};

/** The template's fields as the form writes them. Pay without an amount says nothing, so it is left out. */
export function requisitionTemplateFields(seed: JobFormSeed): RequisitionTemplateFields {
  const paid = seed.salaryMin != null || seed.salaryMax != null;
  return {
    title: seed.title,
    department: seed.department ?? "",
    location: seed.location ?? "",
    region: seed.jobLocationRegion ?? "",
    employmentType: seed.employmentType,
    workplaceType: seed.workplaceType,
    salaryMin: seed.salaryMin?.toString() ?? "",
    salaryMax: seed.salaryMax?.toString() ?? "",
    currency: paid ? (seed.currency ?? "") : "",
    salaryPeriod: paid ? (seed.salaryPeriod ?? "") : "",
  };
}

const PLACE = ["location", "region"] as const;

/** Fields that go together: half of one pay and half of another is nobody's pay. */
const FIELD_GROUPS: ReadonlyArray<ReadonlyArray<keyof RequisitionTemplateFields>> = [
  ["title"],
  ["department"],
  ["employmentType"],
  ["workplaceType"],
  PLACE,
  ["salaryMin", "salaryMax", "currency", "salaryPeriod"],
];

/**
 * The form after choosing a template, changing to another one or going back to
 * none. The template answers what it knows, except for a place already typed,
 * which belongs to this opening. What came from the previous template and was
 * not touched since leaves with it.
 */
export function fillFromTemplate(
  values: RequisitionFormValues,
  next: RequisitionTemplateFields | null,
  previous: RequisitionTemplateFields | null,
): RequisitionFormValues {
  const filled = { ...values };
  for (const group of FIELD_GROUPS) {
    const untouched = previous !== null && group.every((key) => values[key] === previous[key]);
    const typedPlace = group === PLACE && !untouched && group.some((key) => values[key] !== "");
    const answered = next !== null && group.some((key) => next[key] !== "") && !typedPlace;
    const source = answered ? next : untouched ? EMPTY_REQUISITION_FORM : null;
    if (source) Object.assign(filled, Object.fromEntries(group.map((key) => [key, source[key]])));
  }
  return filled;
}
