"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "@/lib/notification-island/toast";

import {
  createCustomRole,
  deleteCustomRole,
  updateCustomRole,
} from "@/features/workspaces/roles-actions";
import {
  PERMISSION_GROUPS,
  isBuiltinRole,
  type RoleScope,
  type Permission,
} from "@/features/workspaces/permissions";
import {
  ROLE_TEMPLATES,
  ROLE_TEMPLATE_IDS,
  roleTemplateScope,
  type RoleTemplateId,
} from "@/features/workspaces/role-templates";
import { DrawerLayout } from "@/features/candidates/DrawerLayout";
import {
  JobTitleRulesField,
  TitleList,
  useJobTitleRules,
} from "@/features/org-chart/JobTitleRules";
import {
  countPeople,
  placeJobTitles,
  type OrgJobTitleUsage,
} from "@/features/org-chart/levels-shared";
import {
  LoaderCircleIcon,
  LockIcon,
  ShieldCheckIcon,
  Trash2Icon,
} from "lucide-react";
import { IconTile } from "@/features/workspaces/settings-ui";
import { AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetClose, SheetTrigger } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { cn } from "@/lib/utils";

export type RoleSummary = {
  key: string;
  name: string;
  permissions: Permission[];
  scope: RoleScope;
  /** Job titles on the org chart the role is suggested for. */
  jobTitles: string[];
  isBuiltin: boolean;
  isOwner: boolean;
  editable: boolean;
  memberCount: number;
  members: {
    id: string;
    name: string;
    image?: string | null;
  }[];
};

const TOTAL_PERMISSIONS = PERMISSION_GROUPS.reduce(
  (n, g) => n + g.permissions.length,
  0,
);

const BLANK_ROLE = "blank";

export function RolesManager({
  roles,
  jobTitles,
}: {
  roles: RoleSummary[];
  /** Job titles in use on the org chart. Null when there is none, or the viewer does not read it whole. */
  jobTitles: OrgJobTitleUsage[] | null;
}) {
  const t = useTranslations("features.workspaces.rolesManager");
  const tPermissions = useTranslations("labels.permissions");
  const [editing, setEditing] = useState<RoleSummary | null>(null);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {roles.map((role) => {
        const fullAccess = role.key === "owner" || role.key === "admin";
        const pct = fullAccess
          ? 100
          : Math.round((role.permissions.length / TOTAL_PERMISSIONS) * 100);
        const scoped =
          role.scope.jobAccess !== "all" ||
          role.scope.departments.length > 0 ||
          role.scope.regions.length > 0;

        return (
          <Card key={role.key} className="gap-0 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <IconTile
                  icon={role.isOwner ? LockIcon : ShieldCheckIcon}
                  tone="sage"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-body font-medium text-near-ink">{role.name}</p>
                    <Badge variant={role.isBuiltin ? "secondary" : "outline"}>
                      {role.isBuiltin ? t("builtIn") : t("custom")}
                    </Badge>
                  </div>
                  {role.isBuiltin && isBuiltinRole(role.key) ? (
                    <p className="mt-0.5 text-caption text-soft-ink">
                      {tPermissions(`roleDescriptions.${role.key}`)}
                    </p>
                  ) : null}
                </div>
              </div>

              <Sheet
                open={editing?.key === role.key}
                onOpenChange={(o) => setEditing(o ? role : null)}
                mobilePresentation="bottom-on-mobile"
              >
                <SheetTrigger asChild>
                  <Button variant="outline" size="sm" className="shrink-0">
                    {role.editable ? t("edit") : t("view")}
                  </Button>
                </SheetTrigger>
                <RoleEditor
                  mode={role.editable ? "edit" : "view"}
                  role={role}
                  roles={roles}
                  titlesInUse={jobTitles}
                  onDone={() => setEditing(null)}
                />
              </Sheet>
            </div>

            <div className="mt-4 space-y-1.5">
              <div className="flex items-center justify-between text-caption">
                <span className="text-soft-ink">{t("permissions")}</span>
                <span className="font-medium tabular-nums text-near-ink">
                  {fullAccess
                    ? t("fullAccess")
                    : `${role.permissions.length} / ${TOTAL_PERMISSIONS}`}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-card-inset">
                <div
                  className={cn(
                    "h-full rounded-full transition-[width]",
                    fullAccess ? "bg-sage-ink" : "bg-sage-ink/70",
                  )}
                  style={{ width: `${Math.max(pct, 4)}%` }}
                />
              </div>
            </div>

            {scoped ? (
              <p className="mt-3 text-caption text-soft-ink">
                {t("scopedSummary", {
                  access:
                    role.scope.jobAccess === "assigned"
                      ? t("scopeAssignedJobs")
                      : role.scope.jobAccess === "unit"
                        ? t("scopeUnitJobs")
                        : t("scopeSelectedFilters"),
                  departments: role.scope.departments.length,
                  regions: role.scope.regions.length,
                })}
              </p>
            ) : null}

            {jobTitles && role.jobTitles.length > 0 ? (
              <p className="mt-3 line-clamp-2 text-caption text-soft-ink [overflow-wrap:anywhere]">
                {t("suggestedFor", { titles: role.jobTitles.join(" · ") })}
              </p>
            ) : null}

            {role.members.length > 0 ? (
              <div className="mt-4 border-t border-hairline pt-4">
                <p className="mb-2 text-caption font-medium text-soft-ink">
                  {t("membersWithRole")}
                </p>
                <AvatarGroup>
                  {role.members.slice(0, 5).map((member) => (
                    <UserAvatar
                      key={member.id}
                      name={member.name}
                      src={member.image}
                      size="sm"
                      className="ring-2 ring-background"
                    />
                  ))}
                  {role.members.length > 5 ? (
                    <AvatarGroupCount>+{role.members.length - 5}</AvatarGroupCount>
                  ) : null}
                </AvatarGroup>
              </div>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}

export function RoleEditor({
  mode,
  role,
  roles,
  titlesInUse,
  onDone,
}: {
  mode: "create" | "edit" | "view";
  role?: RoleSummary;
  /** Every role, to show which one a job title listed in two of them goes to. */
  roles: RoleSummary[];
  /** Job titles in use on the org chart. Null hides the job titles and leaves them as they are. */
  titlesInUse: OrgJobTitleUsage[] | null;
  onDone: () => void;
}) {
  const t = useTranslations("features.workspaces.roleEditor");
  const tTemplates = useTranslations("features.workspaces.roleTemplates");
  const tPermissions = useTranslations("labels.permissions");
  const router = useRouter();
  const readOnly = mode === "view";
  const [template, setTemplate] = useState<RoleTemplateId | typeof BLANK_ROLE>(BLANK_ROLE);
  const [name, setName] = useState(role?.name ?? "");
  const [selected, setSelected] = useState<Set<Permission>>(
    new Set(role?.permissions ?? []),
  );
  const [jobAccess, setJobAccess] = useState<RoleScope["jobAccess"]>(
    role?.scope.jobAccess ?? "all",
  );
  const [departments, setDepartments] = useState(
    role?.scope.departments.join(", ") ?? "",
  );
  const [regions, setRegions] = useState(role?.scope.regions.join(", ") ?? "");
  const jobTitles = useJobTitleRules(role?.jobTitles ?? []);
  const [saving, startSave] = useTransition();
  const [deleting, startDelete] = useTransition();

  function startFrom(choice: RoleTemplateId | typeof BLANK_ROLE) {
    const blank = choice === BLANK_ROLE;
    const scope = blank ? null : roleTemplateScope();
    setTemplate(choice);
    setName(blank ? "" : tTemplates(`${choice}.name`));
    setSelected(new Set(blank ? [] : ROLE_TEMPLATES[choice]));
    setJobAccess(scope?.jobAccess ?? "all");
    setDepartments("");
    setRegions("");
  }

  function toggle(key: Permission, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function save() {
    const permissions = [...selected];
    const scope = {
      jobAccess,
      departments: departments.split(",").map((value) => value.trim()).filter(Boolean),
      regions: regions.split(",").map((value) => value.trim()).filter(Boolean),
    } satisfies RoleScope;
    const input = {
      name,
      permissions,
      scope,
      ...(titlesInUse ? { jobTitles: jobTitles.all } : {}),
    };
    startSave(async () => {
      const result =
        mode === "create"
          ? await createCustomRole(input)
          : await updateCustomRole({ key: role!.key, ...input });
      if (!result.ok) {
        toast.error(result.error ?? t("couldNotSave"));
        return;
      }
      toast.success(mode === "create" ? t("roleCreated") : t("roleUpdated"));
      onDone();
      router.refresh();
    });
  }

  function remove() {
    if (!role) return;
    startDelete(async () => {
      const result = await deleteCustomRole({ key: role.key });
      if (!result.ok) {
        toast.error(result.error ?? t("couldNotDelete"));
        return;
      }
      toast.success(t("roleDeleted"));
      onDone();
      router.refresh();
    });
  }

  const title =
    mode === "create"
      ? t("newRole")
      : mode === "view"
        ? role?.name ?? t("roleFallback")
        : t("editRole", { name: role?.name ?? t("roleFallback") });

  return (
    <DrawerLayout
      title={title}
      className="sm:max-w-2xl"
      description={
        readOnly
          ? t("readOnlyDescription")
          : role?.isBuiltin
            ? t("builtInDescription")
            : t("createDescription")
      }
      footer={
        readOnly ? (
          <SheetClose asChild>
            <Button variant="outline">{t("close")}</Button>
          </SheetClose>
        ) : (
          <>
            {mode === "edit" && role && !role.isBuiltin ? (
              <Button
                variant="ghost"
                className="mr-auto text-destructive hover:text-destructive"
                disabled={deleting || saving}
                onClick={remove}
              >
                {deleting ? (
                  <LoaderCircleIcon className="size-4 animate-spin" />
                ) : (
                  <Trash2Icon className="size-4" />
                )}
                {t("delete")}
              </Button>
            ) : null}
            <SheetClose asChild>
              <Button variant="outline" disabled={saving}>
                {t("cancel")}
              </Button>
            </SheetClose>
            <Button onClick={save} disabled={saving || name.trim().length < 2}>
              {saving ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
              {t("save")}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-5">
        {mode === "create" ? (
          <div className="space-y-2">
            <Label htmlFor="role-template">{t("template")}</Label>
            <Select
              value={template}
              onValueChange={(value) => startFrom(value as RoleTemplateId | typeof BLANK_ROLE)}
            >
              <SelectTrigger
                id="role-template"
                className="w-full"
                aria-describedby="role-template-help"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={BLANK_ROLE}>{t("templateBlank")}</SelectItem>
                {ROLE_TEMPLATE_IDS.map((id) => (
                  <SelectItem key={id} value={id}>
                    {tTemplates(`${id}.name`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p id="role-template-help" className="text-xs text-muted-foreground">
              {template === BLANK_ROLE
                ? t("templateHelp")
                : tTemplates(`${template}.description`)}
            </p>
          </div>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="role-name">{t("roleName")}</Label>
          <Input
            id="role-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("roleNamePlaceholder")}
            disabled={readOnly || Boolean(role?.isBuiltin)}
          />
        </div>

        {titlesInUse && !readOnly ? (
          <div className="space-y-2">
            <JobTitleRulesField
              id="role-job-titles"
              label={t("jobTitles")}
              help={t("jobTitlesHelp")}
              field={jobTitles}
              titles={titlesInUse}
              disabled={saving}
            />
            <RoleJobTitlesPreview
              roleKey={role?.key ?? null}
              roles={roles}
              rules={jobTitles.rules}
              titles={titlesInUse}
            />
          </div>
        ) : null}

        <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
          <div>
            <p className="text-sm font-medium">{t("accessScope")}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("accessScopeHelp")}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="role-job-access">{t("jobs")}</Label>
              <Select value={jobAccess} onValueChange={(value) => setJobAccess(value as RoleScope["jobAccess"])} disabled={readOnly}>
                <SelectTrigger id="role-job-access"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("allMatchingJobs")}</SelectItem>
                  <SelectItem value="unit">{t("unitJobs")}</SelectItem>
                  <SelectItem value="assigned">{t("assignedJobsOnly")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="role-departments">{t("departments")}</Label>
              <Input id="role-departments" value={departments} onChange={(e) => setDepartments(e.target.value)} placeholder={t("departmentsPlaceholder")} disabled={readOnly} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="role-regions">{t("regions")}</Label>
              <Input id="role-regions" value={regions} onChange={(e) => setRegions(e.target.value)} placeholder={t("regionsPlaceholder")} disabled={readOnly} />
            </div>
          </div>
          {jobAccess === "unit" ? (
            <p className="text-xs text-muted-foreground">{t("unitJobsHelp")}</p>
          ) : null}
        </div>

        <div className="space-y-4">
          {PERMISSION_GROUPS.map((group) => (
            <div key={group.id} className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {tPermissions(`groups.${group.id}`)}
              </p>
              <div className="space-y-1.5">
                {group.permissions.map((perm) => (
                  <label
                    key={perm.key}
                    className={cn(
                      "flex items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors",
                      !readOnly && "hover:border-foreground/15",
                      selected.has(perm.key) && "border-near-ink/30 bg-sage-wash/30",
                    )}
                  >
                    <Checkbox
                      checked={selected.has(perm.key)}
                      disabled={readOnly}
                      onCheckedChange={(v) => toggle(perm.key, v === true)}
                      className="mt-0.5"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {tPermissions(`items.${perm.key}.label`)}
                      </span>
                      {perm.hint ? (
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {tPermissions(`items.${perm.key}.hint`)}
                        </span>
                      ) : null}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </DrawerLayout>
  );
}

/** Whom the job titles gather, and those that go to another role instead. */
function RoleJobTitlesPreview({
  roleKey,
  roles,
  rules,
  titles,
}: {
  /** Null while the role is being created. */
  roleKey: string | null;
  roles: RoleSummary[];
  rules: string[];
  titles: OrgJobTitleUsage[];
}) {
  const t = useTranslations("features.workspaces.roleEditor");
  const { mine, elsewhere } = useMemo(() => {
    const lists = roles.map((role) => ({
      titles: role.key === roleKey ? rules : role.jobTitles,
    }));
    if (roleKey === null) lists.push({ titles: rules });
    const at = roleKey === null ? roles.length : roles.findIndex((role) => role.key === roleKey);
    const gathered = placeJobTitles(lists, titles).byLevel[at] ?? [];
    const listed = placeJobTitles([{ titles: rules }], titles).byLevel[0]!;
    return { mine: gathered, elsewhere: listed.filter((title) => !gathered.includes(title)) };
  }, [roleKey, roles, rules, titles]);

  if (rules.length === 0) return null;
  return (
    <div
      role="status"
      className="space-y-1 rounded-[var(--radius-inner)] bg-card-inset px-3.5 py-2.5 text-small text-soft-ink"
    >
      {mine.length > 0 ? (
        <p>
          <span className="font-medium text-near-ink">
            {t("jobTitlesPeople", { count: countPeople(mine) })}
          </span>{" "}
          <TitleList titles={mine} />
        </p>
      ) : null}
      {elsewhere.length > 0 ? (
        <p>
          {t("jobTitlesElsewhere")} <TitleList titles={elsewhere} />
        </p>
      ) : null}
      {mine.length + elsewhere.length === 0 ? <p>{t("jobTitlesNobody")}</p> : null}
    </div>
  );
}
