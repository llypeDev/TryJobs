"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db, workspaceSettings } from "@tryjobs/db";

import { assertNotDemo } from "@/features/demo/assert-not-demo";
import { loadTemplateForJob } from "@/features/job-templates/data";
import { foldTitle } from "@/features/job-templates/title";
import { createJob } from "@/features/jobs/data";
import { checkJobCreateScope } from "@/features/jobs/status";
import { orgChartId } from "@/features/org-chart/href";
import { requirePermission } from "@/features/workspaces/permissions-server";
import { getTranslations } from "@/i18n/server";
import { logAuditEvent } from "@/lib/audit-log";
import { newJobBase } from "@/lib/mcp/tools/jobs/helpers";

import type { RequisitionTemplate } from "./form-values";
import {
  cancelRequisition,
  createRequisition,
  decideRequisition,
  reassignRequisitionApproval,
  recordJobCreatedFromRequisition,
  requisitionReadyForJob,
  sessionRequisitionActor,
  submitRequisition,
  updateRequisition,
  withdrawRequisitionApproval,
} from "./service";
import {
  requisitionCreateSchema,
  requisitionUpdateSchema,
  type RequisitionFailureCode,
} from "./shared";
import { getRequisitionTemplate } from "./templates";

/**
 * Dashboard actions for requisitions. Each returns `{ success, code, error }`
 * with a translated message, never a thrown one (production redacts those).
 */

export type RequisitionActionState = {
  success: boolean;
  code?: RequisitionFailureCode;
  error?: string;
  id?: string;
  jobId?: string;
};

async function failure(code: RequisitionFailureCode): Promise<RequisitionActionState> {
  const t = await getTranslations("features.requisitions.errors");
  return { success: false, code, error: t(code) };
}

function refresh(id?: string) {
  revalidatePath("/dashboard/requisitions");
  if (id) revalidatePath(`/dashboard/requisitions/${id}`);
  revalidatePath("/dashboard");
}

/** The unit picked on the form: left out, cleared (null) or an id. False when it is none of those. */
function readOrgUnitId(input: unknown): string | null | undefined | false {
  const value = (input as { orgUnitId?: unknown } | null)?.orgUnitId;
  if (value === undefined || value === null) return value;
  return (typeof value === "string" ? orgChartId(value) : null) ?? false;
}

/** The template picked on the form: left out, cleared (null) or an id, which the service looks up. */
function readJobTemplateId(input: unknown): string | null | undefined {
  const value = (input as { jobTemplateId?: unknown } | null)?.jobTemplateId;
  return typeof value === "string" || value === null ? value : undefined;
}

/** The template chosen on the form, to fill it in. Null when it is gone or out of reach. */
export async function loadRequisitionTemplateAction(
  templateId: string,
): Promise<RequisitionTemplate | null> {
  return getRequisitionTemplate(await sessionRequisitionActor(), String(templateId));
}

export async function createRequisitionAction(input: unknown): Promise<RequisitionActionState> {
  assertNotDemo();
  const parsed = requisitionCreateSchema.safeParse(input);
  if (!parsed.success) return failure("invalidInput");
  const orgUnitId = readOrgUnitId(input);
  if (orgUnitId === false) return failure("orgUnitNotFound");
  const result = await createRequisition(await sessionRequisitionActor(), parsed.data, {
    orgUnitId,
    jobTemplateId: readJobTemplateId(input),
  });
  if (!result.ok) return failure(result.code);
  refresh(result.requisition.id);
  return { success: true, id: result.requisition.id };
}

export async function updateRequisitionAction(id: string, input: unknown): Promise<RequisitionActionState> {
  assertNotDemo();
  const parsed = requisitionUpdateSchema.safeParse(input);
  if (!parsed.success) return failure("invalidInput");
  const orgUnitId = readOrgUnitId(input);
  if (orgUnitId === false) return failure("orgUnitNotFound");
  const result = await updateRequisition(await sessionRequisitionActor(), String(id), parsed.data, {
    orgUnitId,
    jobTemplateId: readJobTemplateId(input),
  });
  if (!result.ok) return failure(result.code);
  refresh(result.requisition.id);
  return { success: true, id: result.requisition.id };
}

export async function submitRequisitionAction(id: string, approverId: string): Promise<RequisitionActionState> {
  assertNotDemo();
  const result = await submitRequisition(await sessionRequisitionActor(), String(id), String(approverId ?? ""));
  if (!result.ok) return failure(result.code);
  refresh(result.requisition.id);
  return { success: true, id: result.requisition.id };
}

const decideSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  comment: z.string().trim().max(2000).optional(),
});

export async function decideRequisitionAction(
  id: string,
  input: z.input<typeof decideSchema>,
): Promise<RequisitionActionState> {
  assertNotDemo();
  const parsed = decideSchema.safeParse(input);
  if (!parsed.success) return failure("invalidInput");
  const result = await decideRequisition(
    await sessionRequisitionActor(),
    String(id),
    parsed.data.decision,
    parsed.data.comment,
  );
  if (!result.ok) return failure(result.code);
  refresh(result.requisition.id);
  return { success: true, id: result.requisition.id };
}

export async function withdrawRequisitionApprovalAction(id: string): Promise<RequisitionActionState> {
  assertNotDemo();
  const result = await withdrawRequisitionApproval(await sessionRequisitionActor(), String(id));
  if (!result.ok) return failure(result.code);
  refresh(result.requisition.id);
  return { success: true, id: result.requisition.id };
}

export async function reassignRequisitionApprovalAction(
  id: string,
  approverId: string,
): Promise<RequisitionActionState> {
  assertNotDemo();
  const result = await reassignRequisitionApproval(
    await sessionRequisitionActor(),
    String(id),
    String(approverId ?? ""),
  );
  if (!result.ok) return failure(result.code);
  refresh(result.requisition.id);
  return { success: true, id: result.requisition.id };
}

export async function cancelRequisitionAction(id: string): Promise<RequisitionActionState> {
  assertNotDemo();
  const result = await cancelRequisition(await sessionRequisitionActor(), String(id));
  if (!result.ok) return failure(result.code);
  refresh(result.requisition.id);
  return { success: true, id: result.requisition.id };
}

function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    if ((current as { code?: string }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Create a draft job from an approved requisition: title, department,
 * location, employment and workplace type, openings, pay and the place on the
 * org chart come across, and the job remembers the requisition it came from.
 * With a job template, the description, questions and stages come from it.
 */
export async function createJobFromRequisitionAction(
  id: string,
  templateId?: string | null,
): Promise<RequisitionActionState> {
  assertNotDemo();
  const actor = await sessionRequisitionActor();
  const ready = await requisitionReadyForJob(actor, String(id));
  if (!ready.ok) return failure(ready.code);
  const { requisition } = ready;
  const scope = await checkJobCreateScope(requisition.department);
  if (!scope.ok) return failure(scope.code);

  // What was approved always wins; the template fills in what the requisition
  // does not say. A salary is taken whole from one or the other, and so is a
  // place: the template's address and photos show its own.
  const template = await loadTemplateForJob(templateId);
  const base = template?.values ?? newJobBase(requisition.title);
  const approvedSalary = requisition.salaryMin != null || requisition.salaryMax != null;
  const agrees = (approved: string | null, own: string | undefined) =>
    !approved || foldTitle(approved) === foldTitle(own);
  const anotherPlace =
    !agrees(requisition.location, base.location) || !agrees(requisition.region, base.jobLocationRegion);
  const values = {
    ...base,
    title: requisition.title,
    department: requisition.department ?? base.department,
    ...(anotherPlace
      ? {
          location: requisition.location ?? undefined,
          jobLocationRegion: requisition.region ?? undefined,
          officeAddress: undefined,
          officePhotos: [],
        }
      : {}),
    employmentType: requisition.employmentType,
    workplaceType: requisition.workplaceType,
    openings: requisition.openings,
    ...(approvedSalary || !template
      ? {
          salaryMin: requisition.salaryMin ?? undefined,
          salaryMax: requisition.salaryMax ?? undefined,
          currency: requisition.currency ?? undefined,
          salaryPeriod: (requisition.salaryPeriod as "annual" | "monthly" | "hourly" | null) ?? undefined,
        }
      : {}),
  };
  let jobId: string;
  try {
    const job = await createJob(values, {
      requisitionId: requisition.id,
      // Without one, the job goes where any other job of its creator would.
      placement: { orgUnitId: requisition.orgUnitId ?? undefined },
      stages: template?.stages,
      customFields: template?.customFields,
    });
    jobId = job.id;
  } catch (error) {
    if (isUniqueViolation(error)) return failure("requisitionHasJob");
    throw error;
  }
  await recordJobCreatedFromRequisition(actor, requisition.id, jobId);
  refresh(requisition.id);
  revalidatePath("/dashboard/jobs");
  return { success: true, id: requisition.id, jobId };
}

const settingSchema = z.object({ enabled: z.boolean() });

/** Workspace switch: a job is first published only from an approved requisition. */
export async function saveRequireRequisitionAction(
  enabled: boolean,
): Promise<{ ok: boolean; error?: string }> {
  assertNotDemo();
  const context = await requirePermission("settings:edit");
  const parsed = settingSchema.safeParse({ enabled });
  if (!parsed.success) {
    const t = await getTranslations("features.requisitions.errors");
    return { ok: false, error: t("invalidInput") };
  }
  await db
    .insert(workspaceSettings)
    .values({ organizationId: context.organization.id, requireRequisitionToPublish: parsed.data.enabled })
    .onConflictDoUpdate({
      target: workspaceSettings.organizationId,
      set: { requireRequisitionToPublish: parsed.data.enabled, updatedAt: new Date() },
    });
  await logAuditEvent({
    workspaceId: context.organization.id,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: parsed.data.enabled
      ? "settings.require_requisition_enabled"
      : "settings.require_requisition_disabled",
    severity: "info",
  });
  revalidatePath("/settings/hiring");
  return { ok: true };
}
