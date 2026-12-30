import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";

import { db, jobTemplates, user, type CustomFieldValues, type JobTemplate } from "@tryjobs/db";

import { departmentKey } from "@/features/jobs/department";
import { jobToFormValues } from "@/features/jobs/form-values";
import type { JobFormValues } from "@/features/jobs/validation";
import type { RoleScope } from "@/features/workspaces/permissions";
import {
  can,
  getRolePolicy,
  requirePermission,
} from "@/features/workspaces/permissions-server";

import { jobTemplateSeed } from "./content";
import type { JobTemplateOption, JobTemplateStage } from "./shared";
import { readTemplateStages } from "./stages";

/**
 * Reads of the template library for the signed-in person. Opening jobs
 * (`jobs:create`) is enough to use a template; changing the library needs
 * `templates:manage`. A role limited to some departments reaches the templates
 * of those departments and the ones without a department.
 *
 * Asking for headcount (`requisitions:request`) is enough to start a
 * requisition from one: that check is in `features/requisitions/templates.ts`.
 */

/** The part of the library a role reaches. */
export type TemplateReach = {
  workspaceId: string;
  /** Folded departments the role is limited to; empty when it is not limited. */
  departments: ReadonlySet<string>;
};

export type TemplateScope = TemplateReach & { userId: string; userEmail: string };

export function templateReach(
  workspaceId: string,
  scope: Pick<RoleScope, "departments">,
): TemplateReach {
  return { workspaceId, departments: new Set(scope.departments.map(departmentKey)) };
}

/** Throws unless the caller holds what `access` needs. */
export async function requireTemplateScope(access: "use" | "manage"): Promise<TemplateScope> {
  const permission =
    access === "use" && (await can("jobs:create")) ? "jobs:create" : "templates:manage";
  const context = await requirePermission(permission);
  const { scope } = await getRolePolicy(context.organization.id, context.roleKey);
  return {
    ...templateReach(context.organization.id, scope),
    userId: context.user.id,
    userEmail: context.user.email,
  };
}

export function templateInScope(
  scope: Pick<TemplateReach, "departments">,
  department: string | null | undefined,
): boolean {
  const key = departmentKey(department);
  return scope.departments.size === 0 || key === "" || scope.departments.has(key);
}

/**
 * Whether the caller may change a template of this department. A template
 * without a department is everyone's, so a limited role only reads it.
 */
export function templateManageable(
  scope: Pick<TemplateReach, "departments">,
  department: string | null | undefined,
): boolean {
  return scope.departments.size === 0 || scope.departments.has(departmentKey(department));
}

export type JobTemplateListItem = JobTemplateOption & {
  employmentType: string;
  workplaceType: string;
  location: string | null;
  questions: number;
  /** Null when the template follows the default pipeline. */
  stages: number | null;
  updatedAt: Date;
  updatedBy: string | null;
  /** False for a template the caller may use but not change. */
  manageable: boolean;
};

export async function listJobTemplates(): Promise<JobTemplateListItem[]> {
  const scope = await requireTemplateScope("use");
  const rows = await db
    .select({
      id: jobTemplates.id,
      name: jobTemplates.name,
      title: jobTemplates.title,
      roleCode: jobTemplates.roleCode,
      department: jobTemplates.department,
      employmentType: sql<string>`coalesce(${jobTemplates.content}->>'employmentType', 'full_time')`,
      workplaceType: sql<string>`coalesce(${jobTemplates.content}->>'workplaceType', 'onsite')`,
      location: sql<string | null>`${jobTemplates.content}->>'location'`,
      questions: sql<number>`case when jsonb_typeof(${jobTemplates.content}#>'{applicationConfig,questions}') = 'array' then jsonb_array_length(${jobTemplates.content}#>'{applicationConfig,questions}') else 0 end`,
      stages: sql<number | null>`case when jsonb_typeof(${jobTemplates.stages}) = 'array' then jsonb_array_length(${jobTemplates.stages}) end`,
      updatedAt: jobTemplates.updatedAt,
      updatedBy: user.name,
    })
    .from(jobTemplates)
    .leftJoin(user, eq(user.id, jobTemplates.updatedById))
    .where(eq(jobTemplates.workspaceId, scope.workspaceId))
    .orderBy(asc(sql`lower(${jobTemplates.name})`));
  return rows
    .filter((row) => templateInScope(scope, row.department))
    .map((row) => ({ ...row, manageable: templateManageable(scope, row.department) }));
}

/** The templates within reach, by name. The caller has checked the permission. */
export async function readTemplateOptions(reach: TemplateReach): Promise<JobTemplateOption[]> {
  const rows = await db
    .select({
      id: jobTemplates.id,
      name: jobTemplates.name,
      title: jobTemplates.title,
      roleCode: jobTemplates.roleCode,
      department: jobTemplates.department,
    })
    .from(jobTemplates)
    .where(eq(jobTemplates.workspaceId, reach.workspaceId))
    .orderBy(asc(sql`lower(${jobTemplates.name})`));
  return rows.filter((row) => templateInScope(reach, row.department));
}

/** The templates a picker offers, by name. */
export async function listJobTemplateOptions(): Promise<JobTemplateOption[]> {
  return readTemplateOptions(await requireTemplateScope("use"));
}

/** How many templates the reader has, or undefined when the library is not theirs to open. */
export async function countJobTemplates(): Promise<number | undefined> {
  const allowed = (await can("jobs:create")) || (await can("templates:manage"));
  return allowed ? (await listJobTemplateOptions()).length : undefined;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** One template within reach, or null. The caller has checked the permission. */
export async function readTemplate(
  reach: TemplateReach,
  templateId: string | null | undefined,
): Promise<JobTemplate | null> {
  if (!templateId || !UUID.test(templateId)) return null;
  const [row] = await db
    .select()
    .from(jobTemplates)
    .where(and(eq(jobTemplates.workspaceId, reach.workspaceId), eq(jobTemplates.id, templateId)))
    .limit(1);
  return row && templateInScope(reach, row.department) ? row : null;
}

/** One template, or null when it does not exist or is out of the caller's reach. */
export async function getJobTemplate(
  templateId: string | null | undefined,
): Promise<(JobTemplate & { manageable: boolean }) | null> {
  if (!templateId) return null;
  const scope = await requireTemplateScope("use");
  const template = await readTemplate(scope, templateId);
  return template && { ...template, manageable: templateManageable(scope, template.department) };
}

export type JobFromTemplate = {
  templateId: string;
  values: JobFormValues;
  stages: JobTemplateStage[] | null;
  customFields: CustomFieldValues;
};

/**
 * What a job created on the server takes from a template. Null when no
 * template was chosen, or it was deleted since: the job is still created, blank.
 */
export async function loadTemplateForJob(
  templateId: string | null | undefined,
): Promise<JobFromTemplate | null> {
  const template = await getJobTemplate(templateId);
  if (!template) return null;
  const seed = jobTemplateSeed(template);
  return {
    templateId: template.id,
    values: { ...jobToFormValues(seed), slug: undefined },
    stages: readTemplateStages(template.stages),
    customFields: seed.customFields,
  };
}
