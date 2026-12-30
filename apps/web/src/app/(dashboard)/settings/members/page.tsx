import { listMemberChartNotes } from "@/features/org-chart/coverage";
import { listInvitedNames } from "@/features/org-chart/invitees";
import { listJobTitlesForRoles } from "@/features/org-chart/levels";
import { MembersAndRoles } from "@/features/workspaces/MembersSection";
import { getWorkspaceSettingsData } from "@/features/workspaces/data";
import { effectiveRoleKey } from "@/features/workspaces/permissions";
import {
  can,
  listWorkspaceRoles,
  requirePagePermission,
} from "@/features/workspaces/permissions-server";

export const dynamic = "force-dynamic";

export default async function MembersSettingsPage() {
  await requirePagePermission("members:read");
  const [{ members, invitations, inviteLink, context, emailIdentity }, roles, canInvite, canEditMembers, canRemoveMembers, canManageInviteLinks, canRoles, canSetAreas] =
    await Promise.all([
      getWorkspaceSettingsData(),
      listWorkspaceRoles(),
      can("members:invite"),
      can("members:edit"),
      can("members:remove"),
      can("invite_links:manage"),
      can("roles:manage"),
      can("org_coverage:manage"),
    ]);

  const assignableRoles = roles.map((role) => ({
    key: role.key,
    name: role.name,
  }));
  // A legacy key (`member`) shows as the built-in role it resolves to, so the
  // role select and the role counts agree with the member's real permissions.
  const roleKeys = roles.map((role) => role.key);
  const memberItems = members.map((member) => ({
    ...member,
    role: effectiveRoleKey(member.role, roleKeys),
  }));

  const [chartNotes, jobTitles, invitedNames] = await Promise.all([
    canSetAreas ? listMemberChartNotes(roles, memberItems) : null,
    canRoles ? listJobTitlesForRoles() : null,
    canInvite ? listInvitedNames() : new Map<string, string>(),
  ]);
  const pendingInvitations = invitations
    .filter((invitation) => invitation.status === "pending")
    .map((invitation) => ({ ...invitation, personName: invitedNames.get(invitation.id) }));

  // Managing another member's account (reset password / edit profile) is
  // owner-only; never a grantable permission.
  const canManageMemberAccounts = context.roleKey === "owner";

  return (
    <MembersAndRoles
      members={memberItems}
      invitations={pendingInvitations}
      assignableRoles={assignableRoles}
      inviteLink={inviteLink}
      roles={roles}
      canInviteMembers={canInvite}
      canEditMembers={canEditMembers}
      canRemoveMembers={canRemoveMembers}
      canManageInviteLinks={canManageInviteLinks}
      canManageRoles={canRoles}
      canManageMemberAccounts={canManageMemberAccounts}
      canEditMemberAccess={canEditMembers}
      emailIdentity={emailIdentity}
      chartNotes={chartNotes}
      jobTitles={jobTitles}
    />
  );
}
