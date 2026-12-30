import "server-only";

import { and, eq, inArray, isNotNull } from "drizzle-orm";

import { db, invitation, member, orgPeople, session, type OrgImportSummary } from "@tryjobs/db";

import type { WorkspaceContext } from "@/features/workspaces/context";
import { manageMemberRolePrivilegeError } from "@/features/workspaces/permissions-server";
import { logAuditEvent } from "@/lib/audit-log";

import type { LoadAccessReview } from "./access-shared";
import type { OrgSnapshotPlan } from "./snapshot";

/**
 * What a load of the org chart does to the accounts of the people on it: who
 * left loses access, and who is back gets it again. Whoever loads the chart
 * sees the names first and decides (see `OrgChartImportButton`).
 *
 * A load only undoes what a load did. An account someone suspended by hand
 * stays suspended, and one somebody left active for a person who is gone stays
 * active: the members list points at those.
 */

/** A load that leaves out this many people, and this much of the chart, may be only a part of it. */
const INCOMPLETE_PEOPLE = 20;
const INCOMPLETE_SHARE = 0.2;

type Account = { memberId: string; userId: string; name: string; jobTitle: string | null };

type LoadAccessPlan = {
  leaving: Account[];
  returning: Account[];
  /** Whom the change would reach, if the caller were allowed to make it. */
  locked: Account[];
  /** Invitations waiting for someone who is leaving. */
  invitations: { id: string; name: string; jobTitle: string | null }[];
  incomplete: boolean;
};

/** Works out what the load would do to accounts, without doing it. */
export async function planLoadAccess(
  context: WorkspaceContext,
  plan: OrgSnapshotPlan,
): Promise<LoadAccessPlan> {
  const workspaceId = context.organization.id;
  const inLoad = new Set(plan.people.map((person) => person.externalId));
  const person = {
    externalId: orgPeople.externalId,
    name: orgPeople.name,
    jobTitle: orgPeople.jobTitle,
  };
  const [onChart, accounts, invitations] = await Promise.all([
    db
      .select({ externalId: orgPeople.externalId })
      .from(orgPeople)
      .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.active, true))),
    db
      .select({
        ...person,
        active: orgPeople.active,
        memberId: member.id,
        userId: member.userId,
        role: member.role,
        status: member.status,
        leftOrgChartAt: member.leftOrgChartAt,
      })
      .from(orgPeople)
      .innerJoin(member, eq(member.id, orgPeople.memberId))
      .where(eq(orgPeople.workspaceId, workspaceId))
      .orderBy(orgPeople.name),
    db
      .select({ ...person, id: invitation.id })
      .from(invitation)
      .innerJoin(orgPeople, eq(orgPeople.id, invitation.orgPersonId))
      .where(and(eq(invitation.organizationId, workspaceId), eq(invitation.status, "pending")))
      .orderBy(orgPeople.name),
  ]);

  const ceilings = new Map<string, boolean>();
  const mayChange = async (account: { userId: string; role: string }) => {
    if (account.userId === context.user.id) return false;
    if (!ceilings.has(account.role)) {
      const refusal = await manageMemberRolePrivilegeError(context, account.role, account.userId);
      ceilings.set(account.role, refusal === null);
    }
    return ceilings.get(account.role)!;
  };

  const result: LoadAccessPlan = {
    leaving: [],
    returning: [],
    locked: [],
    invitations: invitations.filter((row) => !inLoad.has(row.externalId)),
    incomplete: false,
  };
  for (const row of accounts) {
    const present = inLoad.has(row.externalId);
    const leaves = !present && row.active && row.status === "active";
    const returns = present && row.status === "suspended" && row.leftOrgChartAt !== null;
    if (!leaves && !returns) continue;
    const { memberId, userId, name, jobTitle } = row;
    const list = !(await mayChange(row))
      ? result.locked
      : leaves
        ? result.leaving
        : result.returning;
    list.push({ memberId, userId, name, jobTitle });
  }
  const gone = onChart.filter((row) => !inLoad.has(row.externalId)).length;
  result.incomplete = gone >= INCOMPLETE_PEOPLE && gone > onChart.length * INCOMPLETE_SHARE;
  return result;
}

/** The plan as shown to whoever is loading the chart. */
export function reviewOf(plan: LoadAccessPlan): LoadAccessReview {
  const people = (rows: readonly { name: string; jobTitle: string | null }[]) =>
    rows.map(({ name, jobTitle }) => ({ name, jobTitle }));
  return {
    leaving: people(plan.leaving),
    returning: people(plan.returning),
    locked: people(plan.locked),
    invitations: people(plan.invitations),
    incomplete: plan.incomplete,
  };
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Carries out a plan: `apply` inside the load's transaction, so accounts follow
 * the chart or neither changes, and `record` once it is through. What someone
 * else changed since the plan was made is left as they left it.
 */
export function loadAccessChange(context: WorkspaceContext, plan: LoadAccessPlan) {
  const workspaceId = context.organization.id;
  const changed: { memberId: string; status: "active" | "suspended" }[] = [];
  const canceledIds: string[] = [];
  const idsOf = (accounts: readonly Account[]) => accounts.map((account) => account.memberId);

  return {
    async apply(tx: Transaction): Promise<NonNullable<OrgImportSummary["access"]>> {
      const suspended = plan.leaving.length
        ? await tx
            .update(member)
            .set({ status: "suspended", leftOrgChartAt: new Date() })
            .where(
              and(
                eq(member.organizationId, workspaceId),
                inArray(member.id, idsOf(plan.leaving)),
                eq(member.status, "active"),
              ),
            )
            .returning({ id: member.id, userId: member.userId })
        : [];
      if (suspended.length > 0) {
        await tx.delete(session).where(
          inArray(
            session.userId,
            suspended.map((row) => row.userId),
          ),
        );
      }
      const restored = plan.returning.length
        ? await tx
            .update(member)
            .set({ status: "active", leftOrgChartAt: null })
            .where(
              and(
                eq(member.organizationId, workspaceId),
                inArray(member.id, idsOf(plan.returning)),
                eq(member.status, "suspended"),
                isNotNull(member.leftOrgChartAt),
              ),
            )
            .returning({ id: member.id })
        : [];
      const canceled = plan.invitations.length
        ? await tx
            .update(invitation)
            .set({ status: "canceled" })
            .where(
              and(
                eq(invitation.organizationId, workspaceId),
                inArray(
                  invitation.id,
                  plan.invitations.map((row) => row.id),
                ),
                eq(invitation.status, "pending"),
              ),
            )
            .returning({ id: invitation.id })
        : [];
      changed.push(
        ...suspended.map((row) => ({ memberId: row.id, status: "suspended" as const })),
        ...restored.map((row) => ({ memberId: row.id, status: "active" as const })),
      );
      canceledIds.push(...canceled.map((row) => row.id));
      return {
        suspended: suspended.length,
        restored: restored.length,
        invitationsCanceled: canceled.length,
      };
    },

    async record(): Promise<void> {
      const who = {
        workspaceId,
        actorId: context.user.id,
        actorEmail: context.user.email,
      };
      for (const { memberId, status } of changed) {
        await logAuditEvent({
          ...who,
          action: "member.access_profile_changed",
          resourceType: "member",
          resourceId: memberId,
          severity: status === "active" ? "info" : "warning",
          metadata: { status, via: "org_chart_import" },
        });
      }
      for (const invitationId of canceledIds) {
        await logAuditEvent({
          ...who,
          action: "member.invitation_canceled",
          severity: "info",
          metadata: { invitationId, via: "org_chart_import" },
        });
      }
    },
  };
}
