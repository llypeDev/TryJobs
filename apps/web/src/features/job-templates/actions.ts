"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { validateEntityCustomFields } from "@/features/custom-fields/server";
import { readCustomFieldsFromForm, sanitizeStoredValues } from "@/features/custom-fields/shared";
import { getDashboardJob, listWorkspaceDepartments } from "@/features/jobs/data";
import { resolveCanonicalDepartment } from "@/features/jobs/department";
import { parseJobFormData } from "@/features/jobs/form-data";
import { jobToFormValues } from "@/features/jobs/form-values";
import { can } from "@/features/workspaces/permissions-server";
import { issueText } from "@/i18n/error-text";
import { getTranslations } from "@/i18n/server";

import { jobTemplateContent, jobTemplateSeed } from "./content";
import {
  getJobTemplate,
  listJobTemplateOptions,
  requireTemplateScope,
  templateManageable,
} from "./data";
import {
  createJobTemplate,
  deleteJobTemplate,
  updateJobTemplate,
  type JobTemplateInput,
  type JobTemplateWriteResult,
} from "./service";
import {
  MAX_ROLE_CODE,
  MAX_TEMPLATE_NAME,
  MAX_TEMPLATE_TITLE,
  type JobTemplateErrorCode,
  type JobTemplateOption,
} from "./shared";
import { parseTemplateStages, readTemplateStages, templateStagesFromJob } from "./stages";

export type JobTemplateActionResult =
  | { success: true; templateId: string }
  | { success: false; code: JobTemplateErrorCode; error: string };

/** Returned, never thrown: production hides the text of a thrown error. */
async function failure(
  code: JobTemplateErrorCode,
  error?: string,
): Promise<Extract<JobTemplateActionResult, { success: false }>> {
  const t = await getTranslations("jobs.templates.errors");
  return { success: false, code, error: error ?? t(code) };
}

async function finish(result: JobTemplateWriteResult): Promise<JobTemplateActionResult> {
  if (!result.ok) return failure(result.code);
  revalidatePath("/dashboard/jobs/templates");
  return { success: true, templateId: result.id };
}

function line(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max).trim() : "";
}

/** Creates or updates a template from the template editor, which posts the job form's own fields. */
export async function saveJobTemplateAction(formData: FormData): Promise<JobTemplateActionResult> {
  if (!(await can("templates:manage"))) return failure("notPermitted");
  const scope = await requireTemplateScope("manage");

  const templateId = line(formData.get("templateId"), 64);
  const current = templateId ? await getJobTemplate(templateId) : null;
  if (templateId && !current) return failure("templateNotFound");
  if (current && !current.manageable) return failure("notPermitted");

  const parsed = parseJobFormData(formData);
  if (!parsed.success) {
    const t = await getTranslations("jobs.templates.errors");
    return failure("invalidTemplate", await issueText(parsed.error.issues[0]?.message, t("invalidTemplate")));
  }
  const values = parsed.data;
  if (!templateManageable(scope, values.department)) return failure("scopeDepartment");

  const stages = parseTemplateStages(formData.get("templateStagesJson"));
  if (!stages.ok) return failure("stagesInvalid");

  // A required job field may be left empty here: whoever opens the job fills it.
  const customFields = await validateEntityCustomFields({
    workspaceId: scope.workspaceId,
    entity: "job",
    values: readCustomFieldsFromForm(formData, "customFieldsJson") ?? {},
    existing: current ? sanitizeStoredValues(jobTemplateSeed(current).customFields) : undefined,
    mode: "replace",
    enforceRequired: false,
  });
  if (!customFields.ok) return failure("invalidTemplate", customFields.error);

  const title = line(values.title, MAX_TEMPLATE_TITLE);
  const input: JobTemplateInput = {
    name: line(formData.get("templateName"), MAX_TEMPLATE_NAME) || title,
    title,
    roleCode: line(formData.get("templateRoleCode"), MAX_ROLE_CODE) || null,
    department: resolveCanonicalDepartment(values.department, await listWorkspaceDepartments()) ?? null,
    content: jobTemplateContent(values, customFields.values),
    stages: stages.stages,
  };
  return finish(
    current ? await updateJobTemplate(scope, current.id, input) : await createJobTemplate(scope, input),
  );
}

export async function deleteJobTemplateAction(
  templateId: string,
): Promise<{ success: true } | Extract<JobTemplateActionResult, { success: false }>> {
  if (!(await can("templates:manage"))) return failure("notPermitted");
  const scope = await requireTemplateScope("manage");
  const template = await getJobTemplate(templateId);
  if (!template) return failure("templateNotFound");
  if (!template.manageable) return failure("notPermitted");
  const result = await deleteJobTemplate(scope, template.id);
  if (!result.ok) return failure(result.code);
  revalidatePath("/dashboard/jobs/templates");
  return { success: true };
}

/** Copies a template under a free name, for a variation of the same role. */
export async function duplicateJobTemplateAction(templateId: string): Promise<JobTemplateActionResult> {
  if (!(await can("templates:manage"))) return failure("notPermitted");
  const scope = await requireTemplateScope("manage");
  const template = await getJobTemplate(templateId);
  if (!template) return failure("templateNotFound");
  if (!template.manageable) return failure("notPermitted");

  const t = await getTranslations("jobs.templates");
  const seed = jobTemplateSeed(template);
  let result: JobTemplateWriteResult = { ok: false, code: "nameTaken" };
  for (let copy = 1; copy <= 20 && !result.ok && result.code === "nameTaken"; copy += 1) {
    const suffix = copy === 1 ? t("copySuffix") : t("copySuffixNumbered", { number: copy });
    result = await createJobTemplate(
      scope,
      {
        name: `${template.name.slice(0, MAX_TEMPLATE_NAME - suffix.length - 1)} ${suffix}`,
        title: template.title,
        roleCode: template.roleCode,
        department: template.department,
        content: jobTemplateContent(jobToFormValues(seed), seed.customFields),
        stages: readTemplateStages(template.stages),
      },
      { duplicatedFrom: template.id },
    );
  }
  return finish(result);
}

const fromJobSchema = z.object({
  jobId: z.uuid(),
  name: z.string(),
  roleCode: z.string().optional(),
  includeStages: z.boolean().default(true),
});

/**
 * Keeps a job as a template. A confidential job never becomes one: the library
 * is read by everyone who opens jobs, and its title is part of the secret.
 */
export async function saveJobAsTemplateAction(
  input: z.input<typeof fromJobSchema>,
): Promise<JobTemplateActionResult> {
  if (!(await can("templates:manage"))) return failure("notPermitted");
  const parsed = fromJobSchema.safeParse(input);
  if (!parsed.success) return failure("invalidInput");
  const scope = await requireTemplateScope("manage");
  const source = await getDashboardJob(parsed.data.jobId);
  if (!source) return failure("jobNotFound");
  if (source.job.confidential) return failure("jobConfidential");
  if (!templateManageable(scope, source.job.department)) return failure("scopeDepartment");
  const name = line(parsed.data.name, MAX_TEMPLATE_NAME);
  if (!name) return failure("nameRequired");

  return finish(
    await createJobTemplate(
      scope,
      {
        name,
        title: line(source.job.title, MAX_TEMPLATE_TITLE),
        roleCode: line(parsed.data.roleCode, MAX_ROLE_CODE) || null,
        department: source.job.department,
        content: jobTemplateContent(
          jobToFormValues(source.job),
          sanitizeStoredValues(source.job.customFields),
        ),
        stages: parsed.data.includeStages ? templateStagesFromJob(source.stages) : null,
      },
      { jobId: source.job.id },
    ),
  );
}

/** Templates for a picker that loads when its dialog opens. Empty for whoever may not use them. */
export async function listJobTemplateOptionsAction(): Promise<JobTemplateOption[]> {
  if (!(await can("jobs:create"))) return [];
  return listJobTemplateOptions();
}
