import "server-only";

import { and, eq, inArray, isNull, ne, notExists } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db, member, orgPeople } from "@tryjobs/db";

import { isUnrestrictedScope } from "@/features/search/scope";
import type { WorkspaceContext } from "@/features/workspaces/context";
import { getRolePolicy, manageMemberRolePrivilegeError } from "@/features/workspaces/permissions-server";
import { logAuditEvent } from "@/lib/audit-log";

/**
 * Which workspace member a person on the org chart signs in as. It decides what
 * a member with `unit` job access can see, so every way of setting it is here.
 */

export type PersonMemberFailure = {
  ok: false;
  code:
    | "notPermitted"
    | "personNotFound"
    | "memberNotFound"
    | "memberAlreadyLinked"
    | "restrictedScope";
  /** A ready-to-show reason, when the refusal comes from the role ceiling. */
  message?: string;
};

const refuse = (code: PersonMemberFailure["code"], message?: string): PersonMemberFailure => ({
  ok: false,
  code,
  ...(message ? { message } : {}),
});

type Actor = { workspaceId: string; actorId: string; actorEmail: string };

export async function logPersonMemberChange(
  { workspaceId, actorId, actorEmail }: Actor,
  personId: string,
  metadata: { memberId: string | null; previousMemberId: string | null; via?: "invitation" },
) {
  await logAuditEvent({
    workspaceId,
    actorId,
    actorEmail,
    action: "org_chart.person_member_changed",
    resourceType: "org_person",
    resourceId: personId,
    severity: "warning",
    metadata,
  });
}

/**
 * Link a person to a member, or clear the link. For whoever may change the
 * member's role, held to the same ceiling, and with no limit on their own
 * access: nobody can hand out access they do not have.
 */
export async function setPersonMember(
  context: WorkspaceContext,
  personId: string,
  memberId: string | null,
): Promise<{ ok: true } | PersonMemberFailure> {
  const workspaceId = context.organization.id;
  const policy = await getRolePolicy(workspaceId, context.roleKey);
  if (!policy.permissions.includes("members:edit")) return refuse("notPermitted");
  if (!isUnrestrictedScope(policy.scope)) return refuse("restrictedScope");

  const [person] = await db
    .select({ id: orgPeople.id, memberId: orgPeople.memberId })
    .from(orgPeople)
    .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.id, personId)))
    .limit(1);
  if (!person) return refuse("personNotFound");
  if (person.memberId === memberId) return { ok: true };

  // Both the member being linked and the one being unlinked change access.
  const affected = [memberId, person.memberId].filter((id): id is string => Boolean(id));
  const members = await db
    .select({ id: member.id, userId: member.userId, role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, workspaceId), inArray(member.id, affected)));
  if (memberId && !members.some((row) => row.id === memberId)) {
    return refuse("memberNotFound");
  }
  for (const row of members) {
    const privilegeError = await manageMemberRolePrivilegeError(context, row.role, row.userId);
    if (privilegeError) return refuse("notPermitted", privilegeError);
  }

  if (memberId) {
    const [taken] = await db
      .select({ id: orgPeople.id })
      .from(orgPeople)
      .where(
        and(
          eq(orgPeople.workspaceId, workspaceId),
          eq(orgPeople.memberId, memberId),
          eq(orgPeople.active, true),
          ne(orgPeople.id, personId),
        ),
      )
      .limit(1);
    if (taken) return refuse("memberAlreadyLinked");
  }

  await db.transaction(async (tx) => {
    if (memberId) await releaseMember(tx, { workspaceId, personId, memberId });
    await tx
      .update(orgPeople)
      .set({ memberId })
      .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.id, personId)));
  });
  await logPersonMemberChange(
    { workspaceId, actorId: context.user.id, actorEmail: context.user.email },
    personId,
    { memberId, previousMemberId: person.memberId },
  );
  return { ok: true };
}

type Executor = Pick<typeof db, "select" | "update">;
type PersonMember = { workspaceId: string; personId: string; memberId: string };

/**
 * Take an account back from someone who left the chart, to give it to
 * `personId`. Whoever is hired again comes back as a new person, with a new
 * employee number, and signs in with the account they had.
 */
async function releaseMember(tx: Executor, { workspaceId, personId, memberId }: PersonMember) {
  await tx
    .update(orgPeople)
    .set({ memberId: null })
    .where(
      and(
        eq(orgPeople.workspaceId, workspaceId),
        eq(orgPeople.memberId, memberId),
        eq(orgPeople.active, false),
        ne(orgPeople.id, personId),
      ),
    );
}

/**
 * Link the person an invitation was made for to the member it created. Only
 * when neither has a link to someone on the chart already, so an invitation
 * never moves one. Whether it did. Run it in a transaction.
 */
export async function linkInvitedPerson(tx: Executor, input: PersonMember): Promise<boolean> {
  const [person] = await tx
    .select({ memberId: orgPeople.memberId, active: orgPeople.active })
    .from(orgPeople)
    .where(and(eq(orgPeople.workspaceId, input.workspaceId), eq(orgPeople.id, input.personId)))
    .limit(1);
  if (!person?.active || person.memberId) return false;
  await releaseMember(tx, input);
  const other = alias(orgPeople, "other");
  const linked = await tx
    .update(orgPeople)
    .set({ memberId: input.memberId })
    .where(
      and(
        eq(orgPeople.workspaceId, input.workspaceId),
        eq(orgPeople.id, input.personId),
        eq(orgPeople.active, true),
        isNull(orgPeople.memberId),
        notExists(
          tx
            .select({ id: other.id })
            .from(other)
            .where(and(eq(other.workspaceId, input.workspaceId), eq(other.memberId, input.memberId))),
        ),
      ),
    )
    .returning({ id: orgPeople.id });
  return linked.length > 0;
}
