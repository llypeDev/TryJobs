"use client";

import {
  useMemo,
  useEffect,
  useState,
  useTransition,
  type ComponentType,
} from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "@/lib/notification-island/toast";

import {
  createMemberAction,
  editMemberProfileAction,
  removeWorkspaceMemberAction,
  setMemberPasswordAction,
  updateMemberRolesAction,
  updateMemberAccessAction,
} from "@/features/workspaces/actions";
import {
  generateMemberSenderIdentityAction,
  updateMemberSenderIdentityAction,
} from "@/features/workspaces/sender-identity-actions";
import type {
  WorkspaceEmailIdentityStatus,
  WorkspaceInvitationItem,
  WorkspaceMemberItem,
} from "@/features/workspaces/data";
import {
  InviteTeammatesSheet,
  type InviteLinkState,
} from "@/features/workspaces/InviteTeammatesSheet";
import { InviteLinkButton } from "@/features/workspaces/InviteLinkButton";
import { PendingInvitations } from "@/features/workspaces/PendingInvitations";
import { ShowMore, useShown } from "@/features/workspaces/ShowMore";
import { foldName } from "@/features/candidates/duplicate-signals";
import { asksForReview, type MemberChartNote } from "@/features/org-chart/coverage-shared";
import type { OrgJobTitleUsage } from "@/features/org-chart/levels-shared";
import { MemberCoverageSheet } from "@/features/org-chart/MemberCoverageSheet";
import { roleLabel } from "@/features/workspaces/permissions";
import {
  RoleEditor,
  RolesManager,
  type RoleSummary,
} from "@/features/workspaces/RolesManager";
import {
  CopyIcon,
  EllipsisVerticalIcon,
  GlobeIcon,
  KeyRoundIcon,
  NetworkIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  SettingsIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UserPlusIcon,
  UsersIcon,
} from "lucide-react";
import { GithubIcon } from "@/components/ui/icons/GithubIcon";
import { LinkedinLogo } from "@/components/ui/icons/brands";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ToggleChip } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FileDropzone } from "@/components/ui/FileDropzone";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetClose, SheetTrigger } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DrawerLayout } from "@/features/candidates/DrawerLayout";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { copyText } from "@/lib/utils";
import { listMemberSessionsAction, revokeMemberSessionAction, type SessionDevice } from "@/features/security/session-actions";
import { StatusPill } from "@/components/ui/status-pill";
import { EmailText } from "@/components/ui/email-text";

export type AssignableRole = { key: string; name: string };

const initialActionState = { success: false } as {
  success: boolean;
  error?: string;
};

export function MembersAndRoles({
  members,
  invitations,
  assignableRoles,
  inviteLink,
  roles,
  canInviteMembers,
  canEditMembers,
  canRemoveMembers,
  canManageInviteLinks,
  canManageRoles,
  canManageMemberAccounts,
  canEditMemberAccess,
  emailIdentity,
  chartNotes,
  jobTitles,
}: {
  members: WorkspaceMemberItem[];
  /** The ones nobody has answered. */
  invitations: WorkspaceInvitationItem[];
  assignableRoles: AssignableRole[];
  inviteLink: InviteLinkState;
  roles: RoleSummary[];
  canInviteMembers: boolean;
  canEditMembers: boolean;
  canRemoveMembers: boolean;
  canManageInviteLinks: boolean;
  canManageRoles: boolean;
  canManageMemberAccounts: boolean;
  canEditMemberAccess: boolean;
  emailIdentity: WorkspaceEmailIdentityStatus;
  /**
   * What the org chart says of each member, by member id. Null when there is no
   * chart, or for a viewer who does not set areas.
   */
  chartNotes: Record<string, MemberChartNote> | null;
  /** Job titles in use on the org chart, for roles to be suggested by. Null when they are not the viewer's to see. */
  jobTitles: OrgJobTitleUsage[] | null;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const [creatingRole, setCreatingRole] = useState(false);
  const [tab, setTab] = useState("members");

  return (
    <Tabs value={tab} onValueChange={setTab} className="gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList className="w-auto">
          <TabsTrigger value="members" count={members.length}>
            <UsersIcon aria-hidden className="size-4" />
            {t("tabMembers")}
          </TabsTrigger>
          {canManageRoles ? (
            <TabsTrigger value="roles" count={roles.length}>
              <ShieldCheckIcon aria-hidden className="size-4" />
              {t("tabRoles")}
            </TabsTrigger>
          ) : null}
        </TabsList>

        {canManageRoles && tab === "roles" ? (
          <Sheet open={creatingRole} onOpenChange={setCreatingRole} mobilePresentation="bottom-on-mobile">
            <SheetTrigger asChild>
              <Button>
                <PlusIcon className="size-4" />
                {t("newRole")}
              </Button>
            </SheetTrigger>
            <RoleEditor
              mode="create"
              roles={roles}
              titlesInUse={jobTitles}
              onDone={() => setCreatingRole(false)}
            />
          </Sheet>
        ) : null}
      </div>

      <TabsContent value="members" className="space-y-6">
        <MembersPanel
          members={members}
          invitations={invitations}
          assignableRoles={assignableRoles}
          inviteLink={inviteLink}
          canInviteMembers={canInviteMembers}
          canEditMembers={canEditMembers}
          canRemoveMembers={canRemoveMembers}
          canManageInviteLinks={canManageInviteLinks}
          canManageMemberAccounts={canManageMemberAccounts}
          canEditMemberAccess={canEditMemberAccess}
          emailIdentity={emailIdentity}
          chartNotes={chartNotes}
        />
      </TabsContent>

      {canManageRoles ? (
        <TabsContent value="roles">
          <RolesManager roles={roles} jobTitles={jobTitles} />
        </TabsContent>
      ) : null}
    </Tabs>
  );
}

// Back-compat alias , the page may import either name.
export const MembersSection = MembersAndRoles;

function SocialLinkField({
  icon: Icon,
  label,
  placeholder,
  id,
  value,
  onChange,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  placeholder: string;
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/50">
          <Icon className="size-4" />
        </span>
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="pl-9 text-sm"
        />
      </div>
    </div>
  );
}

function MembersPanel({
  members,
  invitations,
  assignableRoles,
  inviteLink,
  canInviteMembers,
  canEditMembers,
  canRemoveMembers,
  canManageInviteLinks,
  canManageMemberAccounts,
  canEditMemberAccess,
  emailIdentity,
  chartNotes,
}: {
  members: WorkspaceMemberItem[];
  invitations: WorkspaceInvitationItem[];
  assignableRoles: AssignableRole[];
  inviteLink: InviteLinkState;
  canInviteMembers: boolean;
  canEditMembers: boolean;
  canRemoveMembers: boolean;
  canManageInviteLinks: boolean;
  canManageMemberAccounts: boolean;
  canEditMemberAccess: boolean;
  emailIdentity: WorkspaceEmailIdentityStatus;
  chartNotes: Record<string, MemberChartNote> | null;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const router = useRouter();
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [reviewing, setReviewing] = useState(false);
  const [saving, startSave] = useTransition();
  const [editingIdentity, setEditingIdentity] = useState<WorkspaceMemberItem | null>(
    null,
  );
  // Kept apart from `open` so the sheet keeps its title while it slides away.
  const [coverageOf, setCoverageOf] = useState<{ id: string; name: string } | null>(null);
  const [coverageOpen, setCoverageOpen] = useState(false);
  const openCoverage = ({ id, name }: WorkspaceMemberItem) => {
    setCoverageOf({ id, name });
    setCoverageOpen(true);
  };

  const roleName = (key: string) =>
    assignableRoles.find((r) => r.key === key)?.name ?? roleLabel(key);
  const draftFor = (m: WorkspaceMemberItem) => overrides[m.id] ?? m.role;

  const toReview = useMemo(
    () =>
      new Set(
        Object.entries(chartNotes ?? {}).flatMap(([id, note]) => (asksForReview(note) ? id : [])),
      ),
    [chartNotes],
  );
  // With nothing left to review, everyone is back on the list.
  const onlyToReview = reviewing && toReview.size > 0;

  const [visible, waiting] = useMemo(() => {
    const q = foldName(query);
    const matches = (role: string, ...texts: (string | undefined)[]) =>
      (roleFilter === "all" || role === roleFilter) &&
      (!q || texts.some((text) => foldName(text).includes(q)));
    return [
      members
        .filter(
          (m) =>
            (!onlyToReview || toReview.has(m.id)) &&
            matches(overrides[m.id] ?? m.role, m.name, m.email),
        )
        .sort((a, b) => {
          const ao = a.role === "owner" ? 0 : 1;
          const bo = b.role === "owner" ? 0 : 1;
          if (ao !== bo) return ao - bo;
          return a.name.localeCompare(b.name);
        }),
      invitations.filter((item) => matches(item.role, item.personName, item.email)),
    ];
  }, [members, invitations, overrides, query, roleFilter, onlyToReview, toReview]);

  const { shown, hidden, showMore } = useShown(visible);

  const dirty = members.filter(
    (m) => overrides[m.id] !== undefined && overrides[m.id] !== m.role,
  );

  function saveChanges() {
    startSave(async () => {
      const result = await updateMemberRolesAction({
        changes: dirty.map((m) => ({ memberId: m.id, role: overrides[m.id] })),
      });
      if (!result.success) {
        toast.error(result.error ?? t("saveFailed"));
        return;
      }
      toast.success(t("savedRoleChanges", { count: dirty.length }));
      setOverrides({});
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-56 max-w-sm flex-1 items-center gap-3">
          <MemberSearch onSearch={setQuery} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toReview.size > 0 ? (
            <ToggleChip pressed={onlyToReview} onPressedChange={setReviewing}>
              {t("toReview", { count: toReview.size })}
            </ToggleChip>
          ) : null}
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="w-44 shrink-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("allRoles")}</SelectItem>
              {assignableRoles.map((r) => (
                <SelectItem key={r.key} value={r.key}>
                  {r.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {canInviteMembers || canManageInviteLinks ? (
            <>
              {canManageInviteLinks ? (
                <InviteLinkButton
                  inviteLink={inviteLink}
                  assignableRoles={assignableRoles}
                />
              ) : null}
              {canManageMemberAccounts ? (
                <CreateMemberButton assignableRoles={assignableRoles} />
              ) : null}
              {canInviteMembers ? (
                <InviteTeammatesSheet
                  assignableRoles={assignableRoles}
                  pendingInvitations={invitations}
                  trigger={
                    <Button>
                      <UserPlusIcon className="size-4" />
                      {t("invite")}
                    </Button>
                  }
                />
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        {/* The count lives in the tab; the band only names the columns. */}
        <div className="flex items-center justify-between border-b border-hairline bg-card-inset px-5 py-2.5">
          <p className="text-caption font-medium text-soft-ink">{t("memberColumn")}</p>
          <p className="hidden text-caption font-medium text-soft-ink sm:block">{t("roleColumn")}</p>
        </div>
        <CardContent className="p-0">
          <ul className="divide-y">
            {shown.map((member) => {
              const isLockedOwner =
                member.isCurrentUser && member.role === "owner";
              const draft = draftFor(member);
              const changed = draft !== member.role;
              const chartNote = chartNotes?.[member.id];
              const canSetArea = chartNotes !== null && !member.isCurrentUser;
              return (
                <li
                  key={member.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3.5 transition-colors hover:bg-muted/20"
                >
                  <UserAvatar name={member.name} src={member.image} size="sm" />
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      <span className="min-w-0 break-words">{member.name}</span>
                      {member.isCurrentUser ? (
                        <Badge variant="secondary" className="shrink-0">
                          {t("you")}
                        </Badge>
                      ) : null}
                    </p>
                    <p className="text-xs break-words text-muted-foreground">
                      <EmailText value={member.email} />
                    </p>
                    {member.status !== "active" ? (
                      <StatusPill size="sm" tone={member.status === "suspended" ? "warning" : "neutral"} className="mt-1">
                        {member.status === "inactive"
                          ? t("inactive")
                          : member.leftOrgChart
                            ? t("suspendedLeftChart")
                            : t("suspended")}
                      </StatusPill>
                    ) : null}
                    {chartNote?.left ? (
                      <StatusPill size="sm" tone="warning" className="mt-1">
                        {t("leftChart")}
                      </StatusPill>
                    ) : null}
                    {chartNote?.area ? (
                      <MemberAreaNote
                        area={chartNote.area}
                        onOpen={canSetArea ? () => openCoverage(member) : null}
                      />
                    ) : null}
                    {chartNote?.suggestedRole && chartNote.suggestedRole !== draft ? (
                      <SuggestedRoleNote
                        role={roleName(chartNote.suggestedRole)}
                        onUse={
                          canEditMembers && !isLockedOwner
                            ? () =>
                                setOverrides((prev) => ({
                                  ...prev,
                                  [member.id]: chartNote.suggestedRole!,
                                }))
                            : null
                        }
                      />
                    ) : null}
                    {emailIdentity.enabled ? (
                      member.senderLocalPart ? (
                        <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                          <span className="min-w-0 break-words">
                            <EmailText value={`${member.senderLocalPart}@${emailIdentity.domain}`} />
                          </span>
                          {canManageMemberAccounts ? (
                            <button
                              type="button"
                              onClick={() => setEditingIdentity(member)}
                              className="shrink-0 text-muted-foreground/70 hover:text-foreground"
                              title={t("editSenderAddress")}
                            >
                              <PencilIcon className="size-3" />
                            </button>
                          ) : null}
                        </p>
                      ) : canManageMemberAccounts ? (
                        <button
                          type="button"
                          onClick={() =>
                            startSave(async () => {
                              const result = await generateMemberSenderIdentityAction({
                                memberId: member.id,
                              });
                              if (!result.success) {
                                toast.error(
                                  result.error ?? t("generateSenderFailed"),
                                );
                                return;
                              }
                              router.refresh();
                            })
                          }
                          className="text-[11px] text-muted-foreground underline-offset-2 hover:underline"
                        >
                          {t("notSetGenerate")}
                        </button>
                      ) : null
                    ) : null}
                  </div>

                  <div className="ml-auto flex items-center gap-2">
                    {!canEditMembers || isLockedOwner ? (
                      <Badge variant="outline">{roleName(member.role)}</Badge>
                    ) : (
                      <Select
                        value={draft}
                        onValueChange={(value) =>
                          setOverrides((prev) => ({
                            ...prev,
                            [member.id]: value,
                          }))
                        }
                      >
                        <SelectTrigger
                          className={
                            changed
                              ? "w-56 border-near-ink/50 bg-sage-wash/40"
                              : "w-56"
                          }
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {assignableRoles.map((r) => (
                            <SelectItem key={r.key} value={r.key}>
                              {r.name}
                            </SelectItem>
                          ))}
                          {assignableRoles.some((r) => r.key === member.role) ? null : (
                            // A role that no longer exists still shows its name
                            // instead of an empty select.
                            <SelectItem value={member.role}>
                              {roleName(member.role)}
                            </SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                    )}
                    {!member.isCurrentUser &&
                    (canSetArea ||
                      (canEditMembers &&
                        (canManageMemberAccounts || canEditMemberAccess || canRemoveMembers))) ? (
                      <MemberRowActions
                        member={member}
                        workspaceMembers={members}
                        canManageMemberAccounts={canEditMembers && canManageMemberAccounts}
                        canEditMemberAccess={canEditMembers && canEditMemberAccess}
                        canRemoveMembers={canEditMembers && canRemoveMembers}
                        onOpenCoverage={canSetArea ? () => openCoverage(member) : null}
                      />
                    ) : null}
                  </div>
                </li>
              );
            })}
            {visible.length === 0 ? (
              <li className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                <span className="mb-1 flex size-11 items-center justify-center rounded-2xl bg-card-inset text-soft-ink">
                  <UsersIcon aria-hidden className="size-5" />
                </span>
                <p className="text-sm font-medium">{t("noMembersMatch")}</p>
                <p className="text-xs text-muted-foreground">
                  {t("tryDifferentSearch")}
                </p>
              </li>
            ) : null}
          </ul>
        </CardContent>
      </Card>
      <ShowMore hidden={hidden} onClick={showMore} />

      <PendingInvitations
        invitations={waiting}
        roleName={roleName}
        canInvite={canInviteMembers}
      />

      {canEditMembers && dirty.length > 0 ? (
        <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-2xl border border-near-ink/30 bg-card px-4 py-3 shadow-[0_8px_24px_-12px_rgba(31,41,38,0.25)]">
          <p className="text-sm">
            {t.rich("unsavedRoleChanges", {
              count: dirty.length,
              strong: (chunks) => <span className="font-medium">{chunks}</span>,
            })}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => setOverrides({})}
            >
              {t("discard")}
            </Button>
            <Button size="sm" disabled={saving} onClick={saveChanges}>
              {saving ? t("saving") : t("saveChanges")}
            </Button>
          </div>
        </div>
      ) : null}

      <SenderIdentityDialog
        member={editingIdentity}
        onClose={() => setEditingIdentity(null)}
        onSaved={() => {
          setEditingIdentity(null);
          router.refresh();
        }}
      />
      {coverageOf ? (
        <MemberCoverageSheet
          key={coverageOf.id}
          member={coverageOf}
          open={coverageOpen}
          onOpenChange={setCoverageOpen}
        />
      ) : null}
    </div>
  );
}

/** Keeps what is typed to itself, so that a long list catches up without holding the typing back. */
function MemberSearch({ onSearch }: { onSearch: (query: string) => void }) {
  const t = useTranslations("features.workspaces.membersSection");
  const [typed, setTyped] = useState("");
  const [, startSearch] = useTransition();
  return (
    <div className="relative min-w-0 flex-1">
      <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={typed}
        onChange={(e) => {
          const query = e.target.value;
          setTyped(query);
          startSearch(() => onSearch(query));
        }}
        placeholder={t("searchPlaceholder")}
        className="pl-9"
      />
    </div>
  );
}

/** What the member serves on the org chart, or what is missing for them to see any of it. */
function MemberAreaNote({
  area,
  onOpen,
}: {
  area: NonNullable<MemberChartNote["area"]>;
  /** Null on the viewer's own row: nobody sets their own area. */
  onOpen: (() => void) | null;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const text =
    area.gone > 0 ? (
      <StatusPill size="sm" tone="warning">{t("areaToReview")}</StatusPill>
    ) : area.nowhere ? (
      <StatusPill size="sm" tone="warning">{t("noArea")}</StatusPill>
    ) : (
      t("servesCount", { count: area.served })
    );
  if (!onOpen) return <p className="mt-1 text-xs text-muted-foreground">{text}</p>;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mt-1 block rounded-full text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink"
    >
      {text}
    </button>
  );
}

/** Someone whose job title changed on the org chart, and now goes with another role. */
function SuggestedRoleNote({
  role,
  onUse,
}: {
  role: string;
  /** Picks the role, to be saved with the other changes. Null when the viewer may not. */
  onUse: (() => void) | null;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      {t("suggestedRole", { role })}{" "}
      {onUse ? (
        <button
          type="button"
          onClick={onUse}
          className="rounded-sm font-medium text-near-ink underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink"
        >
          {t("useSuggestedRole")}
        </button>
      ) : null}
    </p>
  );
}

// Owner-only edit of a recruiter's virtual sender local-part/display name.
function SenderIdentityDialog({
  member,
  onClose,
  onSaved,
}: {
  member: WorkspaceMemberItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const [localPart, setLocalPart] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [saving, startSaving] = useTransition();

  const open = member !== null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {member ? (
        <DialogContent
          key={member.id}
          onOpenAutoFocus={() => {
            setLocalPart(member.senderLocalPart ?? "");
            setDisplayName(member.senderDisplayName ?? member.name);
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("senderAddressTitle", { name: member.name })}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="sender-local-part" className="text-xs text-muted-foreground">
                {t("localPart")}
              </Label>
              <Input
                id="sender-local-part"
                value={localPart}
                onChange={(e) => setLocalPart(e.target.value)}
                placeholder="maria.silva"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sender-display-name" className="text-xs text-muted-foreground">
                {t("displayName")}
              </Label>
              <Input
                id="sender-display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={member.name}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              {t("cancel")}
            </Button>
            <Button
              disabled={saving}
              onClick={() =>
                startSaving(async () => {
                  const result = await updateMemberSenderIdentityAction({
                    memberId: member.id,
                    localPart,
                    displayName,
                  });
                  if (!result.success) {
                    toast.error(result.error ?? t("senderUpdateFailed"));
                    return;
                  }
                  toast.success(t("senderUpdated"));
                  onSaved();
                })
              }
            >
              {saving ? t("saving") : t("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

// Per-row overflow menu. Collapses "manage account" and "remove" behind a
// single ⋮ so neither is a one-click accident, and gates removal on a confirm.
function MemberRowActions({
  member,
  workspaceMembers,
  canManageMemberAccounts,
  canEditMemberAccess,
  canRemoveMembers,
  onOpenCoverage,
}: {
  member: WorkspaceMemberItem;
  workspaceMembers: WorkspaceMemberItem[];
  canManageMemberAccounts: boolean;
  canEditMemberAccess: boolean;
  canRemoveMembers: boolean;
  /** Null when the viewer does not set areas, or there is no org chart. */
  onOpenCoverage: (() => void) | null;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const [manageOpen, setManageOpen] = useState(false);
  const [accessOpen, setAccessOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-muted-foreground hover:text-foreground"
            aria-label={t("actionsFor", { name: member.name })}
          >
            <EllipsisVerticalIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {canEditMemberAccess ? (
            <DropdownMenuItem onSelect={() => setAccessOpen(true)}>
              <ShieldCheckIcon className="size-4" />
              {t("accessProfile")}
            </DropdownMenuItem>
          ) : null}
          {onOpenCoverage ? (
            <DropdownMenuItem onSelect={onOpenCoverage}>
              <NetworkIcon className="size-4" />
              {t("servedArea")}
            </DropdownMenuItem>
          ) : null}
          {canManageMemberAccounts ? (
            <DropdownMenuItem onSelect={() => setManageOpen(true)}>
              <SettingsIcon className="size-4" />
              {t("manageAccount")}
            </DropdownMenuItem>
          ) : null}
          {(canManageMemberAccounts || onOpenCoverage) && canRemoveMembers ? (
            <DropdownMenuSeparator />
          ) : null}
          {canRemoveMembers ? (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setConfirmOpen(true)}
            >
              <Trash2Icon className="size-4" />
              {t("remove")}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      {canManageMemberAccounts ? (
        <ManageMemberAccountSheet
          member={member}
          workspaceMembers={workspaceMembers}
          open={manageOpen}
          onOpenChange={setManageOpen}
        />
      ) : null}
      {canEditMemberAccess ? (
        <Sheet open={accessOpen} onOpenChange={setAccessOpen} mobilePresentation="bottom-on-mobile">
          <DrawerLayout title={t("accessProfileTitle", { name: member.name })} className="sm:max-w-lg" description={t("accessProfileDescription")}>
            <MemberAccessForm member={member} workspaceMembers={workspaceMembers} onDone={() => setAccessOpen(false)} />
          </DrawerLayout>
        </Sheet>
      ) : null}
      {canRemoveMembers ? (
        <RemoveMemberDialog
          member={member}
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
        />
      ) : null}
    </>
  );
}

function RemoveMemberDialog({
  member,
  open,
  onOpenChange,
}: {
  member: WorkspaceMemberItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("memberId", member.id);
      const result = await removeWorkspaceMemberAction(initialActionState, fd);
      if (!result.success) {
        toast.error(result.error ?? t("removeMemberFailed"));
        return;
      }
      onOpenChange(false);
      toast.success(t("memberRemoved", { name: member.name }));
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("removeMemberTitle", { name: member.name })}</DialogTitle>
          <DialogDescription>
            {t("removeMemberDescription", { name: member.name, email: member.email })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            {t("cancel")}
          </Button>
          <Button variant="destructive" onClick={remove} disabled={isPending}>
            {isPending ? t("removing") : t("removeMember")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Owner-only: reset password / edit a teammate's profile ──────────────────

function ManageMemberAccountSheet({
  member,
  workspaceMembers,
  open,
  onOpenChange,
}: {
  member: WorkspaceMemberItem;
  workspaceMembers: WorkspaceMemberItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  return (
    <Sheet open={open} onOpenChange={onOpenChange} mobilePresentation="bottom-on-mobile">
      <DrawerLayout
        title={t("manageTitle", { name: member.name })}
        className="sm:max-w-lg"
        description={t("manageDescription")}
      >
        <Tabs defaultValue="profile" className="gap-5">
          <TabsList>
            <TabsTrigger value="profile">
              <SettingsIcon className="size-4" />
              {t("tabProfile")}
            </TabsTrigger>
            <TabsTrigger value="password">
              <KeyRoundIcon className="size-4" />
              {t("tabPassword")}
            </TabsTrigger>
            <TabsTrigger value="access">
              <ShieldCheckIcon className="size-4" />
              {t("tabAccess")}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="profile">
            <EditMemberProfileForm
              member={member}
              onDone={() => onOpenChange(false)}
            />
          </TabsContent>
          <TabsContent value="password">
            <ResetMemberPasswordForm
              member={member}
              onDone={() => onOpenChange(false)}
            />
          </TabsContent>
          <TabsContent value="access">
            <MemberAccessForm member={member} workspaceMembers={workspaceMembers} onDone={() => onOpenChange(false)} />
          </TabsContent>
        </Tabs>
      </DrawerLayout>
    </Sheet>
  );
}

function MemberAccessForm({ member, workspaceMembers, onDone }: { member: WorkspaceMemberItem; workspaceMembers: WorkspaceMemberItem[]; onDone: () => void }) {
  const t = useTranslations("features.workspaces.membersSection");
  const locale = useLocale();
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const [sessions, setSessions] = useState<SessionDevice[] | null>(null);
  const [sessionPending, startSession] = useTransition();
  const [form, setForm] = useState({ department: member.department ?? "", region: member.region ?? "", team: member.team ?? "", managerMemberId: member.managerMemberId ?? "none", status: member.status });
  useEffect(() => { void listMemberSessionsAction(member.id).then(setSessions).catch(() => setSessions([])); }, [member.id]);
  function submit() {
    startSave(async () => {
      const result = await updateMemberAccessAction({ memberId: member.id, ...form, managerMemberId: form.managerMemberId === "none" ? null : form.managerMemberId });
      if (!result.success) {
        toast.error(result.error ?? t("accessUpdateFailed"));
        return;
      }
      toast.success(t("accessUpdated")); onDone(); router.refresh();
    });
  }
  return <div className="space-y-4">
    <p className="text-sm text-muted-foreground">{t("accessDescription")}</p>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5"><Label htmlFor="mm-department">{t("department")}</Label><Input id="mm-department" value={form.department} onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))} placeholder={t("departmentPlaceholder")} /></div>
      <div className="space-y-1.5"><Label htmlFor="mm-region">{t("region")}</Label><Input id="mm-region" value={form.region} onChange={(e) => setForm((p) => ({ ...p, region: e.target.value }))} placeholder={t("regionPlaceholder")} /></div>
      <div className="space-y-1.5"><Label htmlFor="mm-team">{t("team")}</Label><Input id="mm-team" value={form.team} onChange={(e) => setForm((p) => ({ ...p, team: e.target.value }))} placeholder={t("teamPlaceholder")} /></div>
      <div className="space-y-1.5"><Label htmlFor="mm-manager">{t("manager")}</Label><Select value={form.managerMemberId} onValueChange={(value) => setForm((p) => ({ ...p, managerMemberId: value }))}><SelectTrigger id="mm-manager"><SelectValue placeholder={t("noManager")} /></SelectTrigger><SelectContent><SelectItem value="none">{t("noManager")}</SelectItem>{workspaceMembers.filter((candidate) => candidate.id !== member.id && candidate.status === "active").map((candidate) => <SelectItem key={candidate.id} value={candidate.id}>{candidate.name}</SelectItem>)}</SelectContent></Select></div>
    </div>
    <div className="space-y-1.5"><Label htmlFor="mm-status">{t("membershipStatus")}</Label><Select value={form.status} onValueChange={(value: typeof form.status) => setForm((p) => ({ ...p, status: value }))}><SelectTrigger id="mm-status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">{t("active")}</SelectItem><SelectItem value="suspended">{t("suspended")}</SelectItem><SelectItem value="inactive">{t("inactive")}</SelectItem></SelectContent></Select></div>
    <div className="space-y-2 border-t pt-4"><div><p className="text-sm font-medium">{t("activeDevices")}</p><p className="text-xs text-muted-foreground">{t("revokeHint")}</p></div>{sessions === null ? <p className="text-xs text-muted-foreground">{t("loadingSessions")}</p> : sessions.length === 0 ? <p className="text-xs text-muted-foreground">{t("noActiveSessions")}</p> : <div className="divide-y rounded-lg border">{sessions.map((item) => <div key={item.id} className="flex items-center gap-3 px-3 py-2.5"><div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{item.userAgent ?? t("unknownDevice")}</p><p className="text-[11px] text-muted-foreground">{item.ipAddress ?? t("unknownIp")} · {item.updatedAt.toLocaleString(locale)}</p></div><Button type="button" size="sm" variant="outline" disabled={sessionPending} onClick={() => startSession(async () => { const result = await revokeMemberSessionAction(member.id, item.id); if (!result.ok) { toast.error(result.error); return; } setSessions((previous) => previous?.filter((session) => session.id !== item.id) ?? []); toast.success(t("sessionRevoked")); })}>{t("revoke")}</Button></div>)}</div>}</div>
    <div className="flex justify-end gap-2 border-t pt-4"><SheetClose asChild><Button variant="ghost" disabled={saving}>{t("cancel")}</Button></SheetClose><Button onClick={submit} disabled={saving}>{saving ? t("saving") : t("saveAccess")}</Button></div>
  </div>;
}

function EditMemberProfileForm({
  member,
  onDone,
}: {
  member: WorkspaceMemberItem;
  onDone: () => void;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const [form, setForm] = useState({
    name: member.name,
    email: member.email,
    jobTitle: member.jobTitle ?? "",
    phone: member.phone ?? "",
    location: member.location ?? "",
    bio: member.bio ?? "",
    linkedinUrl: member.linkedinUrl ?? "",
    githubUrl: member.githubUrl ?? "",
    websiteUrl: member.websiteUrl ?? "",
  });

  const set = (key: keyof typeof form) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  function submit() {
    startSave(async () => {
      const result = await editMemberProfileAction({
        memberId: member.id,
        ...form,
      });
      if (!result.success) {
        toast.error(result.error ?? t("profileUpdateFailed"));
        return;
      }
      toast.success(t("profileUpdated"));
      onDone();
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="mm-name">{t("name")}</Label>
          <Input
            id="mm-name"
            value={form.name}
            onChange={(e) => set("name")(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mm-email">{t("loginEmail")}</Label>
          <Input
            id="mm-email"
            type="email"
            value={form.email}
            onChange={(e) => set("email")(e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="mm-title">{t("jobTitle")}</Label>
          <Input
            id="mm-title"
            value={form.jobTitle}
            onChange={(e) => set("jobTitle")(e.target.value)}
            placeholder={t("jobTitlePlaceholder")}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mm-phone">{t("phone")}</Label>
          <Input
            id="mm-phone"
            value={form.phone}
            onChange={(e) => set("phone")(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="mm-location">{t("location")}</Label>
        <Input
          id="mm-location"
          value={form.location}
          onChange={(e) => set("location")(e.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="mm-bio">{t("bio")}</Label>
        <Textarea
          id="mm-bio"
          value={form.bio}
          onChange={(e) => set("bio")(e.target.value)}
          rows={3}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <SocialLinkField
          id="mm-linkedin"
          icon={LinkedinLogo}
          label={t("linkedin")}
          placeholder="https://linkedin.com/in/usuario"
          value={form.linkedinUrl}
          onChange={set("linkedinUrl")}
        />
        <SocialLinkField
          id="mm-github"
          icon={GithubIcon}
          label={t("github")}
          placeholder="https://github.com/usuario"
          value={form.githubUrl}
          onChange={set("githubUrl")}
        />
        <SocialLinkField
          id="mm-website"
          icon={GlobeIcon}
          label={t("website")}
          placeholder="https://seusite.com"
          value={form.websiteUrl}
          onChange={set("websiteUrl")}
        />
      </div>

      <div className="flex justify-end gap-2 border-t pt-4">
        <SheetClose asChild>
          <Button variant="ghost" disabled={saving}>
            {t("cancel")}
          </Button>
        </SheetClose>
        <Button onClick={submit} disabled={saving || !form.name || !form.email}>
          {saving ? t("saving") : t("saveProfile")}
        </Button>
      </div>
    </div>
  );
}

function ResetMemberPasswordForm({
  member,
  onDone,
}: {
  member: WorkspaceMemberItem;
  onDone: () => void;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const [saving, startSave] = useTransition();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  const mismatch = confirm.length > 0 && password !== confirm;
  const tooShort = password.length > 0 && password.length < 8;

  function submit() {
    if (password !== confirm) {
      toast.error(t("passwordsMismatch"));
      return;
    }
    startSave(async () => {
      const result = await setMemberPasswordAction({
        memberId: member.id,
        password,
      });
      if (!result.success) {
        toast.error(result.error ?? t("passwordResetFailed"));
        return;
      }
      toast.success(t("passwordReset", { name: member.name }));
      setPassword("");
      setConfirm("");
      onDone();
    });
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-warning-clay/25 bg-warning-clay/5 px-3 py-2.5 text-xs text-muted-foreground">
        {t("passwordWarning", { name: member.name })}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="mm-pw">{t("newPassword")}</Label>
        <Input
          id="mm-pw"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
        />
        {tooShort ? (
          <p className="text-xs text-destructive">
            {t("atLeast8Characters")}
          </p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="mm-pw2">{t("confirmPassword")}</Label>
        <Input
          id="mm-pw2"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
        />
        {mismatch ? (
          <p className="text-xs text-destructive">{t("passwordsMismatch")}</p>
        ) : null}
      </div>
      <div className="flex justify-end gap-2 border-t pt-4">
        <SheetClose asChild>
          <Button variant="ghost" disabled={saving}>
            {t("cancel")}
          </Button>
        </SheetClose>
        <Button
          variant="destructive"
          onClick={submit}
          disabled={saving || password.length < 8 || password !== confirm}
        >
          {saving ? t("resetting") : t("resetPassword")}
        </Button>
      </div>
    </div>
  );
}

// ─── Owner-only: create a member account directly (no invite email) ──────────

function generatePassword(): string {
  // Readable but strong: 16 chars from a set without ambiguous glyphs.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function CreateMemberButton({
  assignableRoles,
}: {
  assignableRoles: AssignableRole[];
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen} mobilePresentation="bottom-on-mobile">
      <SheetTrigger asChild>
        <Button variant="outline">
          <PlusIcon className="size-4" />
          {t("createMember")}
        </Button>
      </SheetTrigger>
      <DrawerLayout
        title={t("createMemberTitle")}
        className="sm:max-w-lg"
        description={t("createMemberDescription")}
      >
        <CreateMemberForm
          assignableRoles={assignableRoles}
          onDone={() => setOpen(false)}
        />
      </DrawerLayout>
    </Sheet>
  );
}

function CreateMemberForm({
  assignableRoles,
  onDone,
}: {
  assignableRoles: AssignableRole[];
  onDone: () => void;
}) {
  const t = useTranslations("features.workspaces.membersSection");
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const assignable = assignableRoles.filter((r) => r.key !== "owner");
  const [form, setForm] = useState({
    name: "",
    email: "",
    role: "",
    jobTitle: "",
    image: "",
    password: generatePassword(),
  });

  const set = (key: keyof typeof form) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  function copyPassword() {
    copyText(form.password);
    toast.success(t("passwordCopied"));
  }

  function submit() {
    startSave(async () => {
      const result = await createMemberAction({
        name: form.name,
        email: form.email,
        role: form.role,
        password: form.password,
        image: form.image || undefined,
        jobTitle: form.jobTitle || undefined,
      });
      if (!result.success) {
        toast.error(result.error ?? t("createMemberFailed"));
        return;
      }
      toast.success(t("memberAdded", { name: form.name }));
      onDone();
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <FileDropzone
          value={form.image || null}
          onChange={(url) => set("image")(url ?? "")}
          variant="avatar"
          hint={t("photoHint")}
        />
        <div className="flex-1 space-y-1.5">
          <Label htmlFor="cm-name">{t("fullName")}</Label>
          <Input
            id="cm-name"
            value={form.name}
            onChange={(e) => set("name")(e.target.value)}
            placeholder="Maria Silva"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="cm-email">{t("loginEmail")}</Label>
          <Input
            id="cm-email"
            type="email"
            value={form.email}
            onChange={(e) => set("email")(e.target.value)}
            placeholder="maria@empresa.com.br"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cm-role">{t("role")}</Label>
          <Select value={form.role} onValueChange={set("role")}>
            <SelectTrigger id="cm-role" className="w-full">
              <SelectValue placeholder={t("chooseRole")} />
            </SelectTrigger>
            <SelectContent>
              {assignable.map((r) => (
                <SelectItem key={r.key} value={r.key}>
                  {r.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="cm-title">{t("jobTitle")}</Label>
        <Input
          id="cm-title"
          value={form.jobTitle}
          onChange={(e) => set("jobTitle")(e.target.value)}
          placeholder={t("jobTitlePlaceholder")}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="cm-pw">{t("temporaryPassword")}</Label>
        <div className="flex gap-2">
          <Input
            id="cm-pw"
            value={form.password}
            onChange={(e) => set("password")(e.target.value)}
            className="font-mono"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => set("password")(generatePassword())}
            aria-label={t("regeneratePassword")}
          >
            <RefreshCwIcon className="size-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={copyPassword}
            aria-label={t("copyPassword")}
          >
            <CopyIcon className="size-4" />
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {t("mustChangePassword")}
        </p>
      </div>

      <div className="flex justify-end gap-2 border-t pt-4">
        <SheetClose asChild>
          <Button variant="ghost" disabled={saving}>
            {t("cancel")}
          </Button>
        </SheetClose>
        <Button
          onClick={submit}
          disabled={
            saving ||
            !form.name ||
            !form.email ||
            !form.role ||
            form.password.length < 8
          }
        >
          {saving ? t("creating") : t("createMember")}
        </Button>
      </div>
    </div>
  );
}
