"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db, member, orgPeople } from "@tryjobs/db";

import { loadTemplateForJob } from "@/features/job-templates/data";
import { createJob } from "@/features/jobs/data";
import { checkJobCreateScope } from "@/features/jobs/status";
import { requirePermission } from "@/features/workspaces/permissions-server";
import { getTranslations } from "@/i18n/server";
import { logAuditEvent } from "@/lib/audit-log";
import { newJobBase } from "@/lib/mcp/tools/jobs/helpers";

import { orgChartId } from "./href";
import { peopleBelowViewer, requireOrgReach } from "./reach";

export type ReplacementFailureCode =
  | "notPermitted"
  | "personNotFound"
  | "createScopeRegions"
  | "createScopeDepartment";

export type ReplacementResult =
  | { ok: true; jobId: string }
  | { ok: false; code: ReplacementFailureCode };

/**
 * The member the caller reports to on the chart. Null when the caller or their
 * manager is not linked to a member, or when that manager is the person being
 * replaced.
 */
async function superiorUserId(
  workspaceId: string,
  userId: string,
  replacedPersonId: string,
): Promise<string | null> {
  const caller = alias(orgPeople, "caller");
  const callerMember = alias(member, "caller_member");
  const [row] = await db
    .select({ userId: member.userId })
    .from(caller)
    .innerJoin(callerMember, eq(callerMember.id, caller.memberId))
    .innerJoin(orgPeople, eq(orgPeople.id, caller.managerId))
    .innerJoin(member, eq(member.id, orgPeople.memberId))
    .where(
      and(
        eq(caller.workspaceId, workspaceId),
        eq(callerMember.userId, userId),
        eq(orgPeople.active, true),
        ne(orgPeople.id, replacedPersonId),
        eq(member.status, "active"),
      ),
    )
    .limit(1);
  return row?.userId ?? null;
}

const refuse = (code: ReplacementFailureCode): ReplacementResult => ({ ok: false, code });

/**
 * Open the replacement of a person on the org chart: a draft job with their job
 * title, placed in their unit, confidential from the first moment.
 *
 * The caller needs `jobs:create` and must be allowed to act on the person:
 * someone above them on the chart, or a role that reaches the whole chart.
 * Nobody opens their own replacement, their manager's or a colleague's. The
 * caller joins the hiring team like the creator of any job, which is what lets
 * a member limited to their unit keep seeing a job the unit does not. The
 * caller's own manager joins too, when they are linked to a member: a
 * replacement is not kept from the person who answers for the caller.
 */
export async function openConfidentialReplacementAction(input: {
  personId: string;
  /** Fills in the description, questions and stages. The title stays the person's. */
  templateId?: string | null;
}): Promise<ReplacementResult> {
  const personId = orgChartId(input?.personId);
  if (!personId) return refuse("personNotFound");

  let context;
  let reach;
  try {
    context = await requirePermission("jobs:create");
    reach = await requireOrgReach("org_chart:view");
  } catch {
    return refuse("notPermitted");
  }
  const workspaceId = context.organization.id;
  // Out of reach and unknown answer alike.
  const below = await peopleBelowViewer(reach, [personId]);
  if (!below.has(personId)) return refuse("personNotFound");

  const [person] = await db
    .select({ id: orgPeople.id, jobTitle: orgPeople.jobTitle, unitId: orgPeople.unitId })
    .from(orgPeople)
    .where(
      and(
        eq(orgPeople.workspaceId, workspaceId),
        eq(orgPeople.id, personId),
        eq(orgPeople.active, true),
      ),
    )
    .limit(1);
  if (!person) return refuse("personNotFound");

  // Without a template the draft has no department yet, so a role limited to
  // some departments or regions is refused here, as it is on the new-job form.
  const template = await loadTemplateForJob(input.templateId);
  const scope = await checkJobCreateScope(template?.values.department);
  if (!scope.ok) return refuse(scope.code);

  const title =
    person.jobTitle?.trim() ||
    template?.values.title ||
    (await getTranslations("server.orgChart.replacement"))("defaultTitle");
  const superior = await superiorUserId(workspaceId, context.user.id, person.id);
  const jobTitle = title.slice(0, 200);
  const values = template ? { ...template.values, title: jobTitle } : newJobBase(jobTitle);
  const job = await createJob(values, {
    source: "dashboard",
    team: superior ? [{ userId: superior, role: "hiring_manager" }] : [],
    stages: template?.stages,
    customFields: template?.customFields,
    placement: { orgUnitId: person.unitId, confidential: true, replacesPersonId: person.id },
  });
  await logAuditEvent({
    workspaceId,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "job.created",
    resourceType: "job",
    resourceId: job.id,
    severity: "info",
    // The title and the person stay out of the log: it is read by more people than the job.
    metadata: { source: "org_chart_replacement", confidential: true },
  });
  revalidatePath("/dashboard/jobs");
  return { ok: true, jobId: job.id };
}
