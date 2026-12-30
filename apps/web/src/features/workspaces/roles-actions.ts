"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq } from "drizzle-orm";
import { getTranslations } from "@/i18n/server";
import { z } from "zod";

import { logAuditEvent } from "@/lib/audit-log";
import { assertNotDemoOutsideSandbox } from "@/features/demo/sandbox-access";
import { jobTitleRulesSchema } from "@/features/org-chart/levels-shared";

import { db } from "@tryjobs/db";
import { customRoles, member as authMembers } from "@tryjobs/db";

import {
  grantRolePolicyPrivilegeError,
  manageMemberRolePrivilegeError,
  requirePermission,
} from "@/features/workspaces/permissions-server";
import {
  JOB_ACCESS_LEVELS,
  PERMISSIONS,
  isBuiltinRole,
  normalizeRoleScope,
  roleLabel,
  type RoleScope,
} from "@/features/workspaces/permissions";
import { createLogger } from "@/lib/logger";
import { slugify } from "@/lib/utils";
import { issueText } from "@/i18n/error-text";

const log = createLogger("workspace-roles");

export type RoleActionResult = { ok: boolean; error?: string };

const permissionEnum = z.enum(PERMISSIONS);
const roleScopeSchema = z.object({
  jobAccess: z.enum(JOB_ACCESS_LEVELS).default("all"),
  departments: z.array(z.string().trim().min(1).max(120)).max(100).default([]),
  regions: z.array(z.string().trim().min(1).max(120)).max(100).default([]),
});

type Translate = (key: string, values?: Record<string, string | number>) => string;

function buildRoleSchema(t: Translate) {
  return z.object({
    name: z.string().trim().min(2, t("nameTooShort")).max(40),
    permissions: z.array(permissionEnum).max(PERMISSIONS.length),
    scope: roleScopeSchema.optional(),
    // Left out by whoever does not see the org chart: the stored list stays.
    jobTitles: jobTitleRulesSchema.optional(),
  });
}

export async function createCustomRole(input: {
  name: string;
  permissions: string[];
  scope?: RoleScope;
  jobTitles?: string[];
}): Promise<RoleActionResult> {
  await assertNotDemoOutsideSandbox();
  const context = await requirePermission("roles:manage");
  const t = await getTranslations("server.workspaces.rolesActions");

  const parsed = buildRoleSchema(t).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: await issueText(parsed.error.issues[0]?.message, t("invalidRole")) };
  }

  const privilegeError = await grantRolePolicyPrivilegeError(
    context,
    parsed.data.permissions,
    normalizeRoleScope(parsed.data.scope),
  );
  if (privilegeError) {
    return { ok: false, error: privilegeError };
  }

  const key = slugify(parsed.data.name);
  if (!key) {
    return { ok: false, error: t("invalidRoleName") };
  }
  if (isBuiltinRole(key)) {
    return { ok: false, error: t("collidesWithBuiltin") };
  }

  try {
    await db.insert(customRoles).values({
      workspaceId: context.organization.id,
      key,
      name: parsed.data.name,
      permissions: parsed.data.permissions,
      scope: normalizeRoleScope(parsed.data.scope),
      jobTitles: parsed.data.jobTitles ?? [],
    });
  } catch (error) {
    log.error(error, "createCustomRole failed");
    return { ok: false, error: t("roleNameTaken") };
  }

  await logAuditEvent({
    workspaceId: context.organization.id,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "role.created",
    severity: "warning",
    metadata: {
      key,
      name: parsed.data.name,
      scope: normalizeRoleScope(parsed.data.scope),
      jobTitles: parsed.data.jobTitles?.join(", ") ?? "",
    },
  });

  revalidatePath("/settings/members");
  return { ok: true };
}

export async function updateCustomRole(input: {
  key: string;
  name: string;
  permissions: string[];
  scope?: RoleScope;
  jobTitles?: string[];
}): Promise<RoleActionResult> {
  await assertNotDemoOutsideSandbox();
  const context = await requirePermission("roles:manage");
  const t = await getTranslations("server.workspaces.rolesActions");

  // Owner is the locked keyholder , never editable.
  if (input.key === "owner") {
    return { ok: false, error: t("ownerNotEditable") };
  }
  const parsed = buildRoleSchema(t).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: await issueText(parsed.error.issues[0]?.message, t("invalidRole")) };
  }

  const privilegeError = await grantRolePolicyPrivilegeError(
    context,
    parsed.data.permissions,
    normalizeRoleScope(parsed.data.scope),
  );
  if (privilegeError) {
    return { ok: false, error: privilegeError };
  }

  const { jobTitles } = parsed.data;
  const builtin = isBuiltinRole(input.key);
  // Built-in names are fixed; only their permissions are tunable (stored as an
  // override row). Custom roles keep their editable name.
  const name = builtin ? roleLabel(input.key) : parsed.data.name;

  // Upsert: a built-in's first edit creates its override row; later edits update.
  await db
    .insert(customRoles)
    .values({
      workspaceId: context.organization.id,
      key: input.key,
      name,
      permissions: parsed.data.permissions,
      ...(parsed.data.scope
        ? { scope: normalizeRoleScope(parsed.data.scope) }
        : {}),
      ...(jobTitles ? { jobTitles } : {}),
    })
    .onConflictDoUpdate({
      target: [customRoles.workspaceId, customRoles.key],
      set: {
        name,
        permissions: parsed.data.permissions,
        ...(parsed.data.scope
          ? { scope: normalizeRoleScope(parsed.data.scope) }
          : {}),
        ...(jobTitles ? { jobTitles } : {}),
        updatedAt: new Date(),
      },
    });

  await logAuditEvent({
    workspaceId: context.organization.id,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "role.updated",
    severity: "warning",
    metadata: {
      key: input.key,
      name,
      permissions: parsed.data.permissions,
      scope: normalizeRoleScope(parsed.data.scope),
      ...(jobTitles ? { jobTitles: jobTitles.join(", ") } : {}),
    },
  });

  revalidatePath("/settings/members");
  return { ok: true };
}

/**
 * Delete a custom role nobody holds. Members who hold it are never moved to
 * another role on the way: whatever role we picked for them could open more
 * than the one they had.
 */
export async function deleteCustomRole(input: {
  key: string;
}): Promise<RoleActionResult> {
  await assertNotDemoOutsideSandbox();
  const context = await requirePermission("roles:manage");
  const t = await getTranslations("server.workspaces.rolesActions");

  if (isBuiltinRole(input.key)) {
    return { ok: false, error: t("builtinNotDeletable") };
  }

  const privilegeError = await manageMemberRolePrivilegeError(
    context,
    input.key,
  );
  if (privilegeError) return { ok: false, error: privilegeError };

  const holders = await db.transaction(async (tx) => {
    const [held] = await tx
      .select({ members: count() })
      .from(authMembers)
      .where(
        and(
          eq(authMembers.organizationId, context.organization.id),
          eq(authMembers.role, input.key),
        ),
      );
    if (held?.members) return held.members;
    await tx
      .delete(customRoles)
      .where(
        and(
          eq(customRoles.workspaceId, context.organization.id),
          eq(customRoles.key, input.key),
        ),
      );
    return 0;
  });
  if (holders > 0) return { ok: false, error: t("roleInUse", { count: holders }) };

  await logAuditEvent({
    workspaceId: context.organization.id,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "role.deleted",
    severity: "critical",
    metadata: { key: input.key },
  });

  revalidatePath("/settings/members");
  return { ok: true };
}
