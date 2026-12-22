"use server";

import { and, eq, isNull } from "drizzle-orm";

import { db, jobHiringTeam, jobs } from "@tryjobs/db";

import { requireJobPermission } from "@/features/workspaces/permissions-server";
import { logAuditEvent } from "@/lib/audit-log";

import { generateUniqueJobSlug, unguessableJobSlug } from "./slug";
import { revalidateJobSurfaces } from "./status";

export type JobConfidentialResult =
  | { ok: true }
  | { ok: false; code: "notPermitted" | "jobNotFound" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Make a job confidential, or lift it.
 *
 * Confidential: the job leaves every public list and is reached from then on
 * through its hiring team, or by a role with access to every job. Whoever
 * turns it on joins the hiring team if they are not on it, so they do not lock
 * themselves out, and the job gets a new address nobody can guess: the old one
 * stops working.
 *
 * Lifting it puts the job back under the ordinary rules, lists included.
 */
export async function setJobConfidentialAction(input: {
  jobId: string;
  confidential: boolean;
}): Promise<JobConfidentialResult> {
  const jobId = typeof input?.jobId === "string" && UUID.test(input.jobId) ? input.jobId : null;
  if (!jobId) return { ok: false, code: "jobNotFound" };
  const confidential = input.confidential === true;

  let context;
  try {
    context = await requireJobPermission("jobs:edit", jobId);
  } catch {
    // The guard answers "not allowed" and "not found" alike.
    return { ok: false, code: "notPermitted" };
  }
  const workspaceId = context.organization.id;

  const changed = await db.transaction(async (tx) => {
    const [job] = await tx
      .select({ id: jobs.id, title: jobs.title, slug: jobs.slug, confidential: jobs.confidential })
      .from(jobs)
      .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.id, jobId), isNull(jobs.deletedAt)))
      .for("update")
      .limit(1);
    if (!job) return null;
    if (job.confidential === confidential) return { previousSlug: job.slug, slug: job.slug, same: true };

    let slug = job.slug;
    if (confidential) {
      await tx
        .insert(jobHiringTeam)
        .values({ workspaceId, jobId, userId: context.user.id, role: "recruiter" })
        .onConflictDoNothing({ target: [jobHiringTeam.jobId, jobHiringTeam.userId] });
      slug = await generateUniqueJobSlug(workspaceId, unguessableJobSlug(job.title), jobId);
    }
    await tx
      .update(jobs)
      .set({ confidential, slug })
      .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.id, jobId)));
    return { previousSlug: job.slug, slug, same: false };
  });
  if (!changed) return { ok: false, code: "jobNotFound" };
  if (changed.same) return { ok: true };

  await logAuditEvent({
    workspaceId,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: confidential ? "job.made_confidential" : "job.confidentiality_lifted",
    resourceType: "job",
    resourceId: jobId,
    severity: "warning",
  });
  // Both addresses: the old page must stop answering, the new one start.
  revalidateJobSurfaces(context.organization.slug, { id: jobId, slug: changed.previousSlug });
  if (changed.slug !== changed.previousSlug) {
    revalidateJobSurfaces(context.organization.slug, { id: jobId, slug: changed.slug });
  }
  return { ok: true };
}
