/**
 * What a Pandapé model or process brings to a job template. Client-safe and
 * pure: the drafts wait in the browser while the importer confirms the stages.
 *
 * Left behind on purpose:
 * - sex, age range and years of experience, which a job may not ask for;
 * - salary, address and openings, which belong to one opening and not to the role;
 * - Pandapé's "alternative description", the company's own presentation, which
 *   belongs on the career page.
 */
import { MAX_JOB_QUESTIONS, type JobApplicationQuestion } from "@/features/jobs/config";
import { MAX_ROLE_CODE, MAX_TEMPLATE_NAME, MAX_TEMPLATE_TITLE } from "@/features/job-templates/shared";
import type { EMPLOYMENT_TYPES, WORKPLACE_TYPES } from "@/lib/enum-labels";

import type { PandapeFolder } from "../shared";
import { nameQualifiers, type PandapeRole } from "./groups";
import { readableTitle, splitDescription, type DescriptionSection } from "./text";

type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
type WorkplaceType = (typeof WORKPLACE_TYPES)[number];

export type PandapeTemplateDraft = {
  /** The role's key in the selection. */
  key: string;
  /** Every Pandapé id the template stands for. */
  ids: number[];
  name: string;
  title: string;
  roleCode: string | null;
  employmentType: EmploymentType;
  workplaceType: WorkplaceType;
  education: string | null;
  keywords: string[];
  introduction: string;
  sections: DescriptionSection[];
  questions: JobApplicationQuestion[];
  /** Questions beyond what a TryJobs form holds. */
  leftOutQuestions: string[];
  folders: PandapeFolder[];
};

/** The fields models and processes share, by Pandapé's own names. */
export type PandapeRoleDetail = {
  job?: string | null;
  description?: string | null;
  idContractWorkType?: number | null;
  idWorkingHours?: number | null;
  idWorkMethod?: number | null;
  tags?: string[] | null;
  /** Only on models. */
  idStudy1Min?: number | null;
  skills?: string[] | null;
  idLicenseList?: number[] | null;
};

export type PandapeQuestion = {
  idQuestionnaireQuestion: number;
  /** 1 open, 2 one answer, 3 several answers. */
  type: number;
  question?: string | null;
  answers?: Array<{ answer?: string | null }> | null;
};

const MAX_KEYWORDS = 30;
const MAX_KEYWORD = 60;
const MAX_LABEL = 160;
const MAX_OPTIONS = 20;
const MAX_OPTION = 120;

/** Pandapé dictionary "study1", without the old grade names. */
const EDUCATION: Readonly<Record<number, string>> = {
  1: "Ensino Fundamental",
  2: "Curso profissionalizante",
  3: "Ensino Médio",
  4: "Curso Técnico",
  5: "Ensino Superior",
  6: "Pós-graduação",
  7: "Mestrado",
  8: "Doutorado",
};

/** Pandapé dictionary "license": driving licence categories. */
const LICENSE: Readonly<Record<number, string>> = { 2: "A", 3: "B", 5: "C", 6: "D", 7: "E" };

const PART_TIME_HOURS = new Set([2, 5, 6]);

function employmentType(contract: number | null | undefined, hours: number | null | undefined): EmploymentType {
  // 4 internship; 19 young apprentice; 6 temporary, 16 freelance, 17 contractor, 18 cooperative.
  if (contract === 4) return "internship";
  if (contract === 6 || contract === 16 || contract === 17 || contract === 18) return "contract";
  return contract === 19 || PART_TIME_HOURS.has(hours ?? 0) ? "part_time" : "full_time";
}

function workplaceType(method: number | null | undefined): WorkplaceType {
  return method === 2 ? "remote" : method === 3 ? "hybrid" : "onsite";
}

function line(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

function unique(values: readonly string[], maxLength: number, maxCount: number): string[] {
  const seen = new Map<string, string>();
  for (const value of values.map(line)) {
    if (value && value.length <= maxLength && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
  }
  return [...seen.values()].slice(0, maxCount);
}

function toQuestion(source: PandapeQuestion): JobApplicationQuestion | null {
  const text = line(source.question).replace(/\s*:$/, "");
  if (!text) return null;
  const options =
    source.type === 1
      ? []
      : unique((source.answers ?? []).map((entry) => line(entry.answer).slice(0, MAX_OPTION)), MAX_OPTION, MAX_OPTIONS);
  const long = text.length > MAX_LABEL;
  return {
    id: `pandape-${source.idQuestionnaireQuestion}`,
    label: long ? `${text.slice(0, MAX_LABEL - 1).replace(/\s+\S*$/, "")}…` : text,
    ...(long ? { description: text } : {}),
    required: true,
    ...(options.length > 0 ? { type: "select", options } : { type: "textarea" }),
  };
}

/** A role read from Pandapé, ready to become a template once its stages are confirmed. */
export function pandapeTemplateDraft(
  role: Pick<PandapeRole, "key" | "label" | "code" | "ids" | "source">,
  detail: PandapeRoleDetail,
  questions: readonly PandapeQuestion[],
  folders: readonly PandapeFolder[],
): PandapeTemplateDraft {
  const title = (readableTitle(detail.job) || role.label).slice(0, MAX_TEMPLATE_TITLE);
  // A process has no name of its own: its title is the name.
  const qualifiers = role.source === "model" ? nameQualifiers(role.label, title) : "";
  const { introduction, sections } = splitDescription(detail.description);
  const asked = questions.map(toQuestion).filter((question) => question !== null);
  return {
    key: role.key,
    ids: [...role.ids],
    name: (qualifiers ? `${title} (${qualifiers})` : title).slice(0, MAX_TEMPLATE_NAME),
    title,
    roleCode: role.code?.slice(0, MAX_ROLE_CODE) ?? null,
    employmentType: employmentType(detail.idContractWorkType, detail.idWorkingHours),
    workplaceType: workplaceType(detail.idWorkMethod),
    education: EDUCATION[detail.idStudy1Min ?? 0] ?? null,
    keywords: unique(
      [
        ...(detail.skills ?? []),
        ...(detail.tags ?? []),
        ...(detail.idLicenseList ?? []).flatMap((id) => (LICENSE[id] ? [`CNH ${LICENSE[id]}`] : [])),
      ],
      MAX_KEYWORD,
      MAX_KEYWORDS,
    ),
    introduction,
    sections,
    questions: asked.slice(0, MAX_JOB_QUESTIONS),
    leftOutQuestions: asked.slice(MAX_JOB_QUESTIONS).map((question) => question.label),
    folders: folders.map(({ name, sort }) => ({ name, sort })),
  };
}
