import "server-only";

import { and, eq } from "drizzle-orm";

import { db, externalReferences, jobTemplates } from "@tryjobs/db";

import { logAuditEvent } from "@/lib/audit-log";

import type { JobTemplateContent } from "./content";
import type { JobTemplateStage } from "./shared";

/**
 * Writes to the template library. Callers have already checked the permission
 * and the department scope of the actor (see `requireTemplateScope`).
 */

/** Entity name of a template in `external_references`. */
export const JOB_TEMPLATE_ENTITY = "job_template";

export type JobTemplateActor = { workspaceId: string; userId: string; userEmail?: string };

export type JobTemplateInput = {
  name: string;
  title: string;
  roleCode: string | null;
  department: string | null;
  content: JobTemplateContent;
  stages: JobTemplateStage[] | null;
};

type Executor = Pick<typeof db, "insert">;

/** True when a write failed because the workspace already has a template with that name. */
export function isTemplateNameTaken(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; current && typeof current === "object" && depth < 5; depth += 1) {
    const { code, constraint_name: constraint } = current as { code?: string; constraint_name?: string };
    if (code === "23505") return !constraint || constraint === "job_templates_workspace_name_idx";
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

async function audit(
  actor: JobTemplateActor,
  action: string,
  templateId: string,
  metadata: Record<string, unknown>,
) {
  await logAuditEvent({
    workspaceId: actor.workspaceId,
    actorId: actor.userId,
    actorEmail: actor.userEmail,
    action,
    resourceType: "job_template",
    resourceId: templateId,
    severity: "info",
    metadata,
  });
}

/** Insert only, for callers that hold a transaction and audit on their own. */
export async function insertJobTemplate(
  executor: Executor,
  actor: JobTemplateActor,
  input: JobTemplateInput,
): Promise<string> {
  const [created] = await executor
    .insert(jobTemplates)
    .values({
      workspaceId: actor.workspaceId,
      ...input,
      createdById: actor.userId,
      updatedById: actor.userId,
    })
    .returning({ id: jobTemplates.id });
  return created!.id;
}

export type JobTemplateWriteResult =
  | { ok: true; id: string }
  | { ok: false; code: "nameTaken" | "templateNotFound" };

export async function createJobTemplate(
  actor: JobTemplateActor,
  input: JobTemplateInput,
  /** How the template came to be, for the audit log. */
  origin: { jobId?: string; duplicatedFrom?: string } = {},
): Promise<JobTemplateWriteResult> {
  let id: string;
  try {
    id = await insertJobTemplate(db, actor, input);
  } catch (error) {
    if (isTemplateNameTaken(error)) return { ok: false, code: "nameTaken" };
    throw error;
  }
  await audit(actor, "job_template.created", id, { name: input.name, ...origin });
  return { ok: true, id };
}

export async function updateJobTemplate(
  actor: JobTemplateActor,
  templateId: string,
  input: JobTemplateInput,
): Promise<JobTemplateWriteResult> {
  let updated: { id: string } | undefined;
  try {
    [updated] = await db
      .update(jobTemplates)
      .set({ ...input, updatedById: actor.userId })
      .where(and(eq(jobTemplates.workspaceId, actor.workspaceId), eq(jobTemplates.id, templateId)))
      .returning({ id: jobTemplates.id });
  } catch (error) {
    if (isTemplateNameTaken(error)) return { ok: false, code: "nameTaken" };
    throw error;
  }
  if (!updated) return { ok: false, code: "templateNotFound" };
  await audit(actor, "job_template.updated", templateId, { name: input.name });
  return { ok: true, id: templateId };
}

/**
 * Deletes a template and what links it to another system, so importing again
 * can bring it back. Jobs opened from it are untouched.
 */
export async function deleteJobTemplate(
  actor: JobTemplateActor,
  templateId: string,
): Promise<{ ok: true } | { ok: false; code: "templateNotFound" }> {
  const deleted = await db.transaction(async (tx) => {
    const [row] = await tx
      .delete(jobTemplates)
      .where(and(eq(jobTemplates.workspaceId, actor.workspaceId), eq(jobTemplates.id, templateId)))
      .returning({ name: jobTemplates.name });
    if (!row) return null;
    await tx
      .delete(externalReferences)
      .where(
        and(
          eq(externalReferences.workspaceId, actor.workspaceId),
          eq(externalReferences.entity, JOB_TEMPLATE_ENTITY),
          eq(externalReferences.entityId, templateId),
        ),
      );
    return row;
  });
  if (!deleted) return { ok: false, code: "templateNotFound" };
  await audit(actor, "job_template.deleted", templateId, { name: deleted.name });
  return { ok: true };
}
