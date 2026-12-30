"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";

import { db, jobs, orgUnits } from "@tryjobs/db";

import { assertNotDemo } from "@/features/demo/assert-not-demo";
import {
  can,
  getRolePolicy,
  requireJobPermission,
  requirePermission,
} from "@/features/workspaces/permissions-server";
import { logAuditEvent } from "@/lib/audit-log";

import { ORG_CHART_PATH, orgChartId } from "./href";
import { trailsFor, type OrgUnitOption } from "./job-unit";
import { setPersonMember, type PersonMemberFailure } from "./person-member";
import { canPlaceInUnit, placesInOwnUnits, unitPlaceableSql } from "./placement";
import { unitSearchSql } from "./unit-search";

export type OrgChartActionResult =
  | { ok: true }
  | (Omit<PersonMemberFailure, "code"> & {
      code: PersonMemberFailure["code"] | "jobNotFound" | "unitNotFound";
    });

const refuse = (
  code: Exclude<OrgChartActionResult, { ok: true }>["code"],
): OrgChartActionResult => ({ ok: false, code });

/**
 * Units to place a job or a requisition in, by name or code. For people who can
 * edit jobs or ask for one. A member limited to their own unit finds the units
 * of their part of the chart.
 */
export async function searchOrgUnitsAction(query: string): Promise<OrgUnitOption[]> {
  const { organization, user, roleKey } = await requirePermission(
    (await can("jobs:edit")) ? "jobs:edit" : "requisitions:request",
  );
  const term = String(query ?? "").trim().slice(0, 100);
  if (term.length < 2) return [];
  const { scope } = await getRolePolicy(organization.id, roleKey);
  const match = unitSearchSql(term);
  const rows = await db
    .select({
      id: orgUnits.id,
      name: orgUnits.name,
      externalId: orgUnits.externalId,
      path: orgUnits.path,
    })
    .from(orgUnits)
    .where(
      and(
        eq(orgUnits.workspaceId, organization.id),
        eq(orgUnits.active, true),
        match.where,
        unitPlaceableSql({ workspaceId: organization.id, userId: user.id, scope }),
      ),
    )
    .orderBy(...match.orderBy)
    .limit(25);
  const trails = await trailsFor(organization.id, rows);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    externalId: row.externalId,
    trail: trails.get(row.id) ?? [],
  }));
}

/**
 * Place a job in a unit of the org chart, or take it out of the chart. A member
 * limited to their own unit moves it within their part of the chart: taking it
 * out would hide it from whoever serves that part.
 */
export async function setJobOrgUnitAction(input: {
  jobId: string;
  unitId: string | null;
}): Promise<OrgChartActionResult> {
  const jobId = orgChartId(input.jobId);
  const unitId = input.unitId === null ? null : orgChartId(input.unitId);
  if (!jobId) return refuse("jobNotFound");
  if (input.unitId !== null && !unitId) return refuse("unitNotFound");

  let context;
  try {
    context = await requireJobPermission("jobs:edit", jobId);
  } catch {
    // The guard answers "not allowed" and "not found" alike.
    return refuse("notPermitted");
  }
  const workspaceId = context.organization.id;
  const { scope } = await getRolePolicy(workspaceId, context.roleKey);
  const placer = { workspaceId, userId: context.user.id, scope };

  if (!unitId && placesInOwnUnits(placer)) return refuse("notPermitted");
  if (unitId && !(await canPlaceInUnit(placer, unitId))) return refuse("unitNotFound");

  await db
    .update(jobs)
    .set({ orgUnitId: unitId })
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.id, jobId)));
  await logAuditEvent({
    workspaceId,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "job.org_unit_changed",
    resourceType: "job",
    resourceId: jobId,
    metadata: { orgUnitId: unitId },
  });
  revalidatePath(`/dashboard/jobs/${jobId}`);
  return { ok: true };
}

/** Say which workspace member a person on the org chart signs in as, or clear it. */
export async function linkOrgPersonMemberAction(input: {
  personId: string;
  memberId: string | null;
}): Promise<OrgChartActionResult> {
  const personId = orgChartId(input.personId);
  if (!personId) return refuse("personNotFound");
  const memberId =
    typeof input.memberId === "string" && input.memberId.trim()
      ? input.memberId.trim().slice(0, 200)
      : null;

  let context;
  try {
    context = await requirePermission("members:edit");
    assertNotDemo();
  } catch {
    return refuse("notPermitted");
  }
  const result = await setPersonMember(context, personId, memberId);
  if (!result.ok) return result;
  revalidatePath(ORG_CHART_PATH);
  return { ok: true };
}
