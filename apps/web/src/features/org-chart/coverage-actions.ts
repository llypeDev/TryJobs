"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, sql } from "drizzle-orm";

import { db, orgCoverage, orgPeople, orgUnits } from "@tryjobs/db";

import { assertNotDemo } from "@/features/demo/assert-not-demo";
import { logAuditEvent } from "@/lib/audit-log";

import {
  coverageMember,
  findCoverageTarget,
  getMemberCoverage,
  requireCoverageManager,
  searchCoverageTargets,
} from "./coverage";
import {
  ORG_COVERAGE_LIMIT,
  type MemberCoverage,
  type OrgCoverageActionResult,
  type OrgCoverageFailure,
  type OrgCoverageFailureCode,
  type OrgCoverageTarget,
} from "./coverage-shared";
import { orgChartId } from "./href";

const MEMBERS_PATH = "/settings/members";

const refuse = (code: OrgCoverageFailureCode, message?: string): OrgCoverageFailure => ({
  ok: false,
  code,
  ...(message ? { message } : {}),
});

const memberKey = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, 200) : null;

async function manager() {
  try {
    return await requireCoverageManager();
  } catch {
    return null;
  }
}

/** The area one member serves, for the sheet that edits it. */
export async function getMemberCoverageAction(
  memberId: string,
): Promise<MemberCoverage | OrgCoverageFailure> {
  const id = memberKey(memberId);
  if (!(await manager())) return refuse("notPermitted");
  if (!id) return refuse("memberNotFound");
  return getMemberCoverage(id);
}

/** People and units that can be handed out, by name, job title or code. */
export async function searchCoverageTargetsAction(query: string): Promise<OrgCoverageTarget[]> {
  if (!(await manager())) return [];
  return searchCoverageTargets(String(query ?? ""));
}

/** Give a member one more person or unit of the chart to serve. */
export async function addMemberCoverageAction(input: {
  memberId: string;
  kind: "person" | "unit";
  targetId: string;
}): Promise<OrgCoverageActionResult> {
  const caller = await manager();
  if (!caller) return refuse("notPermitted");
  assertNotDemo();
  const memberId = memberKey(input?.memberId);
  const targetId = orgChartId(input?.targetId);
  const kind = input?.kind === "unit" ? "unit" : "person";
  const found = memberId ? await coverageMember(caller, memberId) : null;
  if (!found) return refuse("memberNotFound");
  if (found.lockedReason) return refuse("notPermitted", found.lockedReason);
  // Out of reach and unknown answer alike.
  const target = targetId ? await findCoverageTarget(caller, kind, targetId) : null;
  if (!target) return refuse("targetNotFound");

  const workspaceId = caller.context.organization.id;
  const [existing] = await db
    .select({ total: count() })
    .from(orgCoverage)
    .where(
      and(eq(orgCoverage.workspaceId, workspaceId), eq(orgCoverage.memberId, found.member.id)),
    );
  if ((existing?.total ?? 0) >= ORG_COVERAGE_LIMIT) return refuse("tooMany");

  const [added] = await db
    .insert(orgCoverage)
    .values({
      workspaceId,
      memberId: found.member.id,
      personId: kind === "person" ? target.id : null,
      unitId: kind === "unit" ? target.id : null,
      createdById: caller.context.user.id,
    })
    .onConflictDoNothing()
    .returning({ id: orgCoverage.id });
  // Already served: nothing changed, so nothing to record.
  if (!added) return { ok: true };
  await logAuditEvent({
    workspaceId,
    actorId: caller.context.user.id,
    actorEmail: caller.context.user.email,
    action: "org_coverage.added",
    resourceType: "member",
    resourceId: found.member.id,
    severity: "warning",
    metadata: { kind, targetId: target.id },
  });
  revalidatePath(MEMBERS_PATH);
  return { ok: true };
}

/** Take a person or unit of the chart off a member's area. */
export async function removeMemberCoverageAction(entryId: string): Promise<OrgCoverageActionResult> {
  const caller = await manager();
  if (!caller) return refuse("notPermitted");
  assertNotDemo();
  const id = orgChartId(entryId);
  const workspaceId = caller.context.organization.id;
  const [entry] = id
    ? await db
        .select({
          id: orgCoverage.id,
          memberId: orgCoverage.memberId,
          personId: orgCoverage.personId,
          unitId: orgCoverage.unitId,
          onChart: sql<boolean>`coalesce(${orgPeople.active}, ${orgUnits.active}, false)`,
        })
        .from(orgCoverage)
        .leftJoin(orgPeople, eq(orgPeople.id, orgCoverage.personId))
        .leftJoin(orgUnits, eq(orgUnits.id, orgCoverage.unitId))
        .where(and(eq(orgCoverage.workspaceId, workspaceId), eq(orgCoverage.id, id)))
        .limit(1)
    : [];
  const kind = entry?.personId ? "person" : "unit";
  const targetId = entry?.personId ?? entry?.unitId;
  if (!entry || !targetId) return refuse("targetNotFound");
  // A caller limited to their part of the chart takes back only what is in it.
  // What left the chart is in nobody's part, and anyone who sees it may clear it.
  if (entry.onChart && !(await findCoverageTarget(caller, kind, targetId))) {
    return refuse("targetNotFound");
  }
  const found = await coverageMember(caller, entry.memberId);
  if (!found) return refuse("memberNotFound");
  if (found.lockedReason) return refuse("notPermitted", found.lockedReason);

  await db
    .delete(orgCoverage)
    .where(and(eq(orgCoverage.workspaceId, workspaceId), eq(orgCoverage.id, entry.id)));
  await logAuditEvent({
    workspaceId,
    actorId: caller.context.user.id,
    actorEmail: caller.context.user.email,
    action: "org_coverage.removed",
    resourceType: "member",
    resourceId: entry.memberId,
    severity: "warning",
    metadata: { kind, targetId },
  });
  revalidatePath(MEMBERS_PATH);
  return { ok: true };
}
