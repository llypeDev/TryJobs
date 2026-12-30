"use server";

import crypto from "node:crypto";
import { createElement } from "react";
import { revalidatePath } from "next/cache";

import { revalidatePublicBoard } from "@/lib/public-urls";
import { headers } from "next/headers";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getTranslations } from "@/i18n/server";

import { auth } from "@/lib/auth";
import { storage } from "@/lib/storage";
import { logAuditEvent } from "@/lib/audit-log";
import { sendWorkspaceEmail } from "@/lib/email";
import { getWorkspaceEmailBranding } from "@/lib/email/branding";
import { createLogger } from "@/lib/logger";
import { getTryJobsPublicOrigin } from "@/lib/public-origin";
import { db } from "@tryjobs/db";
import { convertAndStoreLogo } from "@/lib/logo-convert";
import {
  account as authAccounts,
  customRoles,
  invitation,
  member as authMembers,
  organization as authOrganizations,
  orgPeople,
  session as authSessions,
  user as authUsers,
  workspaceSettings,
} from "@tryjobs/db";
import { isBuiltinRole } from "@/features/workspaces/permissions";
import { isValidTimeZone } from "@/features/reports/window";
import { provisionMemberSenderIdentity } from "@/features/workspaces/sender-identity";
import {
  WelcomeEmail,
  WorkspaceInvitation,
  workspaceInvitationSubject,
} from "@tryjobs/emails";
import {
  getWorkspaceContext,
  type WorkspaceContext,
} from "@/features/workspaces/context";
import {
  assignRolePrivilegeError,
  manageMemberRolePrivilegeError,
  requirePermission,
} from "@/features/workspaces/permissions-server";
import { assertNotDemo } from "@/features/demo/assert-not-demo";
import { assertNotDemoOutsideSandbox } from "@/features/demo/sandbox-access";
import { invitedPeople } from "@/features/org-chart/invitees";
import { readableName } from "@/features/org-chart/person-name";
import {
  linkInvitedPerson,
  logPersonMemberChange,
  setPersonMember,
} from "@/features/org-chart/person-member";
import { customRoleName } from "@/features/workspaces/role-names";
import {
  boardBrandingSchema,
  boardStyles,
  logoStyles,
} from "@/features/workspaces/board";
import { INVITE_BATCH } from "@/features/workspaces/invite-batch";
import { errorText, issueText } from "@/i18n/error-text";

type ServerTranslator = Awaited<ReturnType<typeof getTranslations>>;

type ActionResult = {
  success: boolean;
  error?: string;
  /** The action worked, but something the person should know about did not (an email that could not be sent). */
  warning?: string;
  organizationId?: string;
};

// Role may be a built-in key OR a workspace custom-role key , validated at
// runtime against the workspace via isAssignableRole().
const inviteMemberSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  role: z.string().trim().min(1),
});

const updateMemberRoleSchema = z.object({
  memberId: z.string().trim().min(1),
  role: z.string().trim().min(1),
});

const updateMemberAccessSchema = z.object({
  memberId: z.string().trim().min(1),
  department: z.string().trim().max(120).optional().nullable(),
  region: z.string().trim().max(120).optional().nullable(),
  team: z.string().trim().max(120).optional().nullable(),
  managerMemberId: z.string().trim().min(1).optional().nullable(),
  status: z.enum(["active", "inactive", "suspended"]),
});

async function isAssignableRole(
  organizationId: string,
  role: string,
): Promise<boolean> {
  if (isBuiltinRole(role)) return true;
  const [row] = await db
    .select({ id: customRoles.id })
    .from(customRoles)
    .where(
      and(
        eq(customRoles.workspaceId, organizationId),
        eq(customRoles.key, role),
      ),
    )
    .limit(1);
  return Boolean(row);
}

const removeMemberSchema = z.object({
  memberId: z.string().trim().min(1),
});

// Accept an absolute http(s) URL or a locally-uploaded /uploads/... path;
// empty → null so clearing an upload persists.
function optionalUploadUrl(t: ServerTranslator) {
  return z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine(
    (value) =>
      value === null ||
      value.startsWith("/uploads/") ||
      /^https?:\/\//.test(value),
    t("logoMustBeValidUrl"),
  );
}


function workspaceProfileSchema(t: ServerTranslator) {
  return z.object({
  name: z.string().trim().min(1, t("workspaceNameRequired")).max(120),
  // Accept an absolute http(s) URL or a locally-uploaded /uploads/... path.
  logoUrl: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : ""))
    .refine(
      (value) =>
        value === "" ||
        value.startsWith("/uploads/") ||
        /^https?:\/\//.test(value),
      t("logoMustBeValidUrl"),
    ),
    sidebarLogoStyle: z.enum(logoStyles).default("bordered"),
    sidebarLogoUrl: optionalUploadUrl(t),
    sidebarLogoDarkUrl: optionalUploadUrl(t),
  });
}

function addDays(date: Date, days: number) {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + days);
  return nextDate;
}

async function getAuthUserByEmail(email: string) {
  const [authUser] = await db
    .select()
    .from(authUsers)
    .where(eq(sql`lower(${authUsers.email})`, email.trim().toLowerCase()))
    .limit(1);

  return authUser ?? null;
}

async function countOwners(organizationId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(authMembers)
    .where(
      and(
        eq(authMembers.organizationId, organizationId),
        eq(authMembers.role, "owner"),
      ),
    );

  return row?.count ?? 0;
}

function isOwnerRole(role: string) {
  return role === "owner";
}

// Sacred rule: invitations and shareable links never mint owners. The Owner
// role is only reachable by promoting an existing member (updateMemberRoles),
// which an owner does deliberately , guarding against a fat-finger invite.

const log = createLogger("workspaces");

export async function updateWorkspaceBoardBrandingAction(
  _previousState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    // Public board branding + hero URLs render on the demo's own domain.
    await assertNotDemoOutsideSandbox();
    const context = await requirePermission("settings:edit");
    const rawBoardStyle = formData.get("boardStyle");
    const rawLogoStyle = formData.get("logoStyle");
    const parsed = boardBrandingSchema.safeParse({
      tagline: formData.get("tagline") ?? undefined,
      description: formData.get("description") ?? undefined,
      websiteUrl: formData.get("websiteUrl") ?? undefined,
      primaryColor: formData.get("primaryColor") ?? undefined,
      heroImageUrl: formData.get("heroImageUrl") ?? undefined,
      jobHeroImageUrl: formData.get("jobHeroImageUrl") ?? undefined,
      portalHeroImageUrl: formData.get("portalHeroImageUrl") ?? undefined,
      boardStyle:
        typeof rawBoardStyle === "string" &&
        boardStyles.includes(rawBoardStyle as (typeof boardStyles)[number])
          ? rawBoardStyle
          : undefined,
      logoStyle:
        typeof rawLogoStyle === "string" &&
        logoStyles.includes(rawLogoStyle as (typeof logoStyles)[number])
          ? rawLogoStyle
          : undefined,
      hideTryJobsBranding: formData.get("hideTryJobsBranding") === "true",
    });

    if (!parsed.success) {
      return {
        success: false,
        error: await issueText(parsed.error.issues[0]?.message, t("invalidBoardBranding")),
      };
    }

    const values = {
      tagline: parsed.data.tagline,
      description: parsed.data.description,
      websiteUrl: parsed.data.websiteUrl,
      primaryColor: parsed.data.primaryColor,
      heroImageUrl: parsed.data.heroImageUrl,
      jobHeroImageUrl: parsed.data.jobHeroImageUrl,
      portalHeroImageUrl: parsed.data.portalHeroImageUrl,
      boardStyle: parsed.data.boardStyle,
      logoStyle: parsed.data.logoStyle,
      hideTryJobsBranding: parsed.data.hideTryJobsBranding,
    };

    await db
      .insert(workspaceSettings)
      .values({
        organizationId: context.organization.id,
        ...values,
      })
      .onConflictDoUpdate({
        target: workspaceSettings.organizationId,
        set: {
          ...values,
          updatedAt: new Date(),
        },
      });

    revalidatePath("/settings");
    revalidatePublicBoard(context.organization.slug);
    return { success: true };
  } catch (error) {
    log.error(error, "updateWorkspaceBoardBrandingAction failed");
    return {
      success: false,
      error:
        await errorText(error, t("unableToUpdateBoardBranding")),
    };
  }
}

export async function updateWorkspaceProfileAction(
  _previousState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    // Workspace name/logo are shared by every demo visitor; logo URLs are
    // fetched server-side by convertAndStoreLogo.
    assertNotDemo();
    const context = await requirePermission("settings:edit");
    const rawSidebarLogoStyle = formData.get("sidebarLogoStyle");
    const parsed = workspaceProfileSchema(t).safeParse({
      name: formData.get("name"),
      logoUrl: formData.get("logoUrl"),
      sidebarLogoStyle:
        typeof rawSidebarLogoStyle === "string" &&
        logoStyles.includes(rawSidebarLogoStyle as (typeof logoStyles)[number])
          ? rawSidebarLogoStyle
          : undefined,
      sidebarLogoUrl: formData.get("sidebarLogoUrl"),
      sidebarLogoDarkUrl: formData.get("sidebarLogoDarkUrl"),
    });

    if (!parsed.success) {
      return {
        success: false,
        error: await issueText(parsed.error.issues[0]?.message, t("invalidWorkspaceProfile")),
      };
    }

    // Only a submitted value is changed. An empty value clears the zone to UTC.
    const rawTimeZone = formData.get("timezone");
    const timeZone = typeof rawTimeZone === "string" ? rawTimeZone.trim() : null;
    if (timeZone && !isValidTimeZone(timeZone)) {
      return { success: false, error: t("invalidTimeZone") };
    }

    await db
      .update(authOrganizations)
      .set({
        name: parsed.data.name,
        logo: parsed.data.logoUrl || null,
      })
      .where(eq(authOrganizations.id, context.organization.id));

    // Convert logo for email compatibility if a new logo was uploaded
    if (parsed.data.logoUrl) {
      try {
        await convertAndStoreLogo({
          organizationId: context.organization.id,
          logoUrl: parsed.data.logoUrl,
          storage,
        });
      } catch (error) {
        // Log but don't fail the profile update
        console.error("[Workspace] Failed to convert logo for email:", error);
      }
    }
    
    await db
      .insert(workspaceSettings)
      .values({
        organizationId: context.organization.id,
        sidebarLogoStyle: parsed.data.sidebarLogoStyle,
      })
      .onConflictDoUpdate({
        target: workspaceSettings.organizationId,
        set: {
          sidebarLogoStyle: parsed.data.sidebarLogoStyle,
          updatedAt: new Date(),
        },
      });

    // Sidebar wordmark config lives in workspace_settings (upsert).
    const sidebarValues = {
      sidebarLogoStyle: parsed.data.sidebarLogoStyle ?? "bordered",
      sidebarLogoUrl: parsed.data.sidebarLogoUrl || null,
      sidebarLogoDarkUrl: parsed.data.sidebarLogoDarkUrl || null,
      ...(timeZone !== null ? { timezone: timeZone || null } : {}),
    };
    await db
      .insert(workspaceSettings)
      .values({ organizationId: context.organization.id, ...sidebarValues })
      .onConflictDoUpdate({
        target: workspaceSettings.organizationId,
        set: { ...sidebarValues, updatedAt: new Date() },
      });

    revalidatePath("/settings");
    revalidatePath("/dashboard");

    await logAuditEvent({
      workspaceId: context.organization.id,
      actorId: context.user.id,
      actorEmail: context.user.email,
      action: "settings.profile_updated",
      severity: "info",
      metadata: { name: parsed.data.name },
    });

    return { success: true };
  } catch (error) {
    log.error(error, "updateWorkspaceProfileAction failed");
    return {
      success: false,
      error:
        t("unableToUpdateWorkspace"),
    };
  }
}

type InviteOneResult =
  | {
      ok: true;
      /** `linked`: they were a member already, and are now who the invitation says on the org chart. */
      outcome: "added" | "invited" | "linked";
      /** False when the invitation or welcome email could not be sent. The invitation itself exists and can be resent. */
      emailSent: boolean;
    }
  | { ok: false; reason: string };

type Invite = {
  email: string;
  role: string;
  /** Who they are on the org chart. */
  person?: { id: string; name: string };
};

/**
 * Send a workspace email and say whether it left. `sendWorkspaceEmail` reports
 * a failed send as `false` instead of throwing, so a caller that ignores the
 * result tells the admin an invitation went out when it did not.
 */
async function deliverWorkspaceEmail(
  workspaceId: string,
  options: Parameters<typeof sendWorkspaceEmail>[1],
): Promise<boolean> {
  const delivered = await sendWorkspaceEmail(workspaceId, options);
  if (!delivered) log.warn({ workspaceId }, "workspace invitation email was not sent");
  return Boolean(delivered);
}

/** Why nobody can be invited to this role, or null. */
async function inviteRoleRefusal(
  context: WorkspaceContext,
  role: string,
  t: ServerTranslator,
): Promise<string | null> {
  if (isOwnerRole(role)) return t("inviteOwnerBlocked");
  if (!(await isAssignableRole(context.organization.id, role))) return t("unknownRole");
  return assignRolePrivilegeError(context, role);
}

/** Email the link that accepts an invitation. Whether it left, which the pending list shows. */
async function sendInvitationEmail(
  context: WorkspaceContext,
  invite: Invite & { id: string },
): Promise<boolean> {
  const [branding, roleName] = await Promise.all([
    getWorkspaceEmailBranding(context.organization.id),
    customRoleName(context.organization.id, invite.role),
  ]);
  const delivered = await deliverWorkspaceEmail(context.organization.id, {
    to: invite.email,
    subject: workspaceInvitationSubject({
      inviterName: context.user.name,
      workspaceName: context.organization.name,
    }),
    react: createElement(WorkspaceInvitation, {
      inviteeName: invite.person
        ? readableName(invite.person.name).split(" ")[0]
        : invite.email.split("@")[0],
      inviterName: context.user.name,
      workspaceName: context.organization.name,
      role: invite.role,
      roleName,
      acceptUrl: `${getTryJobsPublicOrigin()}/invite/${invite.id}`,
      branding,
    }),
  });
  await db
    .update(invitation)
    .set({ emailFailedAt: delivered ? null : new Date() })
    .where(eq(invitation.id, invite.id));
  return delivered;
}

/**
 * Core invite logic for a single person. Caller must have already authorized
 * the actor. Does NOT revalidate , callers revalidate once. Existing user →
 * added to the org immediately. New user → pending invitation + email. Role is
 * assumed already validated as assignable, and the person on the org chart as
 * someone the actor may invite.
 */
async function inviteOneMember(
  context: WorkspaceContext,
  { email, role, person }: Invite,
  t: ServerTranslator,
): Promise<InviteOneResult> {
  const audit = { email, role, ...(person ? { orgPersonId: person.id } : {}) };
  const authUser = await getAuthUserByEmail(email);

  if (authUser) {
    // A `user` row surviving with no active membership means they were
    // removed before (this workspace is the only org they could ever have
    // belonged to). Re-adding them is silent by default; without an email
    // they'd have no idea access came back.
    const [existingMembership] = await db
      .select({ id: authMembers.id, status: authMembers.status })
      .from(authMembers)
      .where(
        and(
          eq(authMembers.organizationId, context.organization.id),
          eq(authMembers.userId, authUser.id),
        ),
      )
      .limit(1);

    // Never touch an existing member's role from the invite path: it would let
    // an invite demote an owner (and the last owner). Role changes go through
    // updateWorkspaceMemberRoleAction, which enforces owner protections.
    if (existingMembership) {
      // Someone who came back has to be let in again, not invited.
      if (existingMembership.status === "suspended" || existingMembership.status === "inactive") {
        return { ok: false, reason: t("accountNotActive") };
      }
      // Saying who they are on the org chart is still worth doing, for a caller
      // who could do it from the chart.
      const linked = person ? await setPersonMember(context, person.id, existingMembership.id) : null;
      if (linked?.ok) return { ok: true, outcome: "linked", emailSent: true };
      return {
        ok: false,
        reason:
          linked?.code === "memberAlreadyLinked" ? t("accountOfAnotherPerson") : t("alreadyMember"),
      };
    }

    const memberId = crypto.randomUUID();
    const inserted = await db
      .insert(authMembers)
      .values({
        id: memberId,
        organizationId: context.organization.id,
        userId: authUser.id,
        role,
        createdAt: new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: authMembers.id });

    if (inserted.length === 0) {
      // Lost a race with a concurrent add: they are a member now.
      return { ok: false, reason: t("alreadyMember") };
    }

    await provisionMemberSenderIdentity(db, {
      organizationId: context.organization.id,
      memberId,
      userId: authUser.id,
      name: authUser.name,
    });

    if (person) {
      const link = { workspaceId: context.organization.id, personId: person.id, memberId };
      if (await db.transaction((tx) => linkInvitedPerson(tx, link))) {
        await logPersonMemberChange(
          {
            workspaceId: context.organization.id,
            actorId: context.user.id,
            actorEmail: context.user.email,
          },
          person.id,
          { memberId, previousMemberId: null, via: "invitation" },
        );
      }
    }

    await db
      .update(invitation)
      .set({ status: "accepted" })
      .where(
        and(
          eq(invitation.organizationId, context.organization.id),
          eq(sql`lower(${invitation.email})`, email),
          eq(invitation.status, "pending"),
        ),
      );

    const branding = await getWorkspaceEmailBranding(context.organization.id);
    const welcomeSent = await deliverWorkspaceEmail(context.organization.id, {
      to: email,
      subject: t("addedBackSubject", { workspace: context.organization.name }),
      react: createElement(WelcomeEmail, {
        userName: authUser.name,
        workspaceName: context.organization.name,
        dashboardUrl: `${getTryJobsPublicOrigin()}/login`,
        branding,
      }),
    });

    await logAuditEvent({
      workspaceId: context.organization.id,
      actorId: context.user.id,
      actorEmail: context.user.email,
      action: "member.invited",
      severity: "info",
      metadata: audit,
    });
    return { ok: true, outcome: "added", emailSent: welcomeSent };
  }

  const [existingInvitation] = await db
    .select({ id: invitation.id })
    .from(invitation)
    .where(
      and(
        eq(invitation.organizationId, context.organization.id),
        eq(sql`lower(${invitation.email})`, email),
        eq(invitation.status, "pending"),
      ),
    )
    .limit(1);

  if (existingInvitation) {
    return { ok: false, reason: t("alreadyPendingInvitation") };
  }

  const invitationId = crypto.randomUUID();
  await db.insert(invitation).values({
    id: invitationId,
    organizationId: context.organization.id,
    email,
    role,
    orgPersonId: person?.id ?? null,
    status: "pending",
    expiresAt: addDays(new Date(), 7),
    inviterId: context.user.id,
  });

  const invitationSent = await sendInvitationEmail(context, {
    id: invitationId,
    email,
    role,
    person,
  });

  await logAuditEvent({
    workspaceId: context.organization.id,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "member.invited",
    severity: "info",
    metadata: audit,
  });
  return { ok: true, outcome: "invited", emailSent: invitationSent };
}

export async function inviteWorkspaceMemberAction(
  _previousState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const context = await requirePermission("members:invite");
    const parsed = inviteMemberSchema.safeParse({
      email: formData.get("email"),
      role: formData.get("role"),
    });

    if (!parsed.success) {
      return {
        success: false,
        error: await issueText(parsed.error.issues[0]?.message, t("invalidInvitation")),
      };
    }

    const refusal = await inviteRoleRefusal(context, parsed.data.role, t);
    if (refusal) {
      return { success: false, error: refusal };
    }

    const result = await inviteOneMember(context, parsed.data, t);
    if (!result.ok) {
      return { success: false, error: result.reason };
    }
    revalidatePath("/settings");
    return result.emailSent
      ? { success: true }
      : { success: true, warning: t("invitationEmailNotSent") };
  } catch (error) {
    log.error(error, "inviteWorkspaceMemberAction failed");
    return {
      success: false,
      error: t("unableToInviteMember"),
    };
  }
}

function bulkInviteSchema(t: ServerTranslator) {
  return z.object({
  invites: z
    .array(
      z.object({
        email: z
          .email()
          .trim()
          .transform((value) => value.toLowerCase()),
        role: z.string().trim().min(1),
        personId: z.uuid().optional(),
      }),
    )
    .min(1, t("addAtLeastOneEmail"))
    .max(100, t("upToHundredInvites")),
  });
}

export type BulkInviteResult = {
  success: boolean;
  error?: string;
  sent?: number;
  added?: number;
  /** Members already, and now linked to who they are on the org chart. */
  linked?: number;
  skipped?: { email: string; reason: string }[];
  /** Invited or added, but the email could not be sent. The invitation exists and can be resent from the pending list. */
  emailFailed?: string[];
};

/**
 * Invite a list of people. A long list comes in parts, as each email takes its
 * time: `more` in the form says another part follows, and only the last one
 * refreshes the pages.
 */
export async function inviteWorkspaceMembersAction(
  _previousState: BulkInviteResult,
  formData: FormData,
): Promise<BulkInviteResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const context = await requirePermission("members:invite");

    const raw = formData.get("invites");
    let payload: unknown;
    try {
      payload = JSON.parse(typeof raw === "string" ? raw : "[]");
    } catch {
      return { success: false, error: t("invalidInviteData") };
    }

    const parsed = bulkInviteSchema(t).safeParse({ invites: payload });
    if (!parsed.success) {
      return {
        success: false,
        error: await issueText(parsed.error.issues[0]?.message, t("invalidInvites")),
      };
    }

    // Dedupe by email (last role wins).
    const byEmail = new Map(parsed.data.invites.map((row) => [row.email, row]));
    const people = await invitedPeople(
      [...byEmail.values()].flatMap((row) => row.personId ?? []),
    );

    const skipped: { email: string; reason: string }[] = [];
    const emailFailed: string[] = [];
    const outcomes = { invited: 0, added: 0, linked: 0 };
    const refusals = new Map<string, string | null>();

    for (const { email, role, personId } of byEmail.values()) {
      if (!refusals.has(role)) refusals.set(role, await inviteRoleRefusal(context, role, t));
      const person = personId ? people.get(personId) : undefined;
      const refusal =
        refusals.get(role) ??
        (personId && !person
          ? t("personNotOnChart")
          : person?.taken === "member"
            ? t("personHasAccount")
            : person?.taken === "invited"
              ? t("personAlreadyInvited")
              : null);
      if (refusal) {
        skipped.push({ email, reason: refusal });
        continue;
      }
      const result = await inviteOneMember(context, { email, role, person }, t);
      if (!result.ok) {
        skipped.push({ email, reason: result.reason });
        continue;
      }
      // Two addresses for one person: the first one is theirs.
      if (person) person.taken = result.outcome === "invited" ? "invited" : "member";
      outcomes[result.outcome] += 1;
      if (!result.emailSent) emailFailed.push(email);
    }

    if (formData.get("more") !== "1") revalidatePath("/settings");
    return {
      success: true,
      sent: outcomes.invited,
      added: outcomes.added,
      linked: outcomes.linked,
      skipped,
      emailFailed,
    };
  } catch (error) {
    log.error(error, "inviteWorkspaceMembersAction failed");
    return { success: false, error: t("unableToSendInvites") };
  }
}


export async function updateWorkspaceMemberRoleAction(
  _previousState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    await assertNotDemoOutsideSandbox();
    const context = await requirePermission("members:edit");
    const parsed = updateMemberRoleSchema.safeParse({
      memberId: formData.get("memberId"),
      role: formData.get("role"),
    });

    if (!parsed.success) {
      return {
        success: false,
        error: await issueText(parsed.error.issues[0]?.message, t("invalidRoleUpdate")),
      };
    }

    if (!(await isAssignableRole(context.organization.id, parsed.data.role))) {
      return { success: false, error: t("unknownRole") };
    }

    const privilegeError = await assignRolePrivilegeError(
      context,
      parsed.data.role,
    );
    if (privilegeError) {
      return { success: false, error: privilegeError };
    }

    const [targetMember] = await db
      .select({
        id: authMembers.id,
        userId: authMembers.userId,
        role: authMembers.role,
      })
      .from(authMembers)
      .where(
        and(
          eq(authMembers.id, parsed.data.memberId),
          eq(authMembers.organizationId, context.organization.id),
        ),
      )
      .limit(1);

    if (!targetMember) {
      return { success: false, error: t("memberNotFound") };
    }

    const targetPrivilegeError = await manageMemberRolePrivilegeError(
      context,
      targetMember.role,
      targetMember.userId,
    );
    if (targetPrivilegeError) {
      return { success: false, error: targetPrivilegeError };
    }

    // Consistent with the bulk action: you can't strip your own Owner role.
    if (
      targetMember.id === context.membership.id &&
      isOwnerRole(targetMember.role) &&
      parsed.data.role !== "owner"
    ) {
      return { success: false, error: t("cannotRemoveOwnOwnerRole") };
    }

    if (
      isOwnerRole(targetMember.role) &&
      parsed.data.role !== "owner" &&
      (await countOwners(context.organization.id)) <= 1
    ) {
      return { success: false, error: t("workspaceMustKeepOwner") };
    }

    await db
      .update(authMembers)
      .set({ role: parsed.data.role })
      .where(eq(authMembers.id, parsed.data.memberId));

    await logAuditEvent({
      workspaceId: context.organization.id,
      actorId: context.user.id,
      actorEmail: context.user.email,
      action: "member.role_changed",
      resourceType: "member",
      resourceId: parsed.data.memberId,
      severity: "warning",
      metadata: { newRole: parsed.data.role },
    });
    revalidatePath("/settings");
    return { success: true };
  } catch (error) {
    log.error(error, "updateWorkspaceMemberRoleAction failed");
    return {
      success: false,
      error: t("unableToUpdateMember"),
    };
  }
}

const bulkRolesSchema = z.object({
  changes: z
    .array(
      z.object({
        memberId: z.string().trim().min(1),
        role: z.string().trim().min(1),
      }),
    )
    .min(1)
    .max(200),
});

/**
 * Apply many member-role changes at once (one global "Save changes" instead of
 * a button per row). Guards the owner invariant: a workspace keeps ≥1 owner and
 * you can't strip your own Owner role.
 */
export async function updateMemberRolesAction(input: {
  changes: { memberId: string; role: string }[];
}): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    await assertNotDemoOutsideSandbox();
    const context = await requirePermission("members:edit");
    const parsed = bulkRolesSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: t("invalidChanges") };
    }

    for (const change of parsed.data.changes) {
      if (!(await isAssignableRole(context.organization.id, change.role))) {
        return { success: false, error: t("unknownRole") };
      }
      const privilegeError = await assignRolePrivilegeError(
        context,
        change.role,
      );
      if (privilegeError) {
        return { success: false, error: privilegeError };
      }
    }

    const ids = parsed.data.changes.map((c) => c.memberId);
    const targets = await db
      .select({ id: authMembers.id, userId: authMembers.userId, role: authMembers.role })
      .from(authMembers)
      .where(
        and(
          eq(authMembers.organizationId, context.organization.id),
          inArray(authMembers.id, ids),
        ),
      );
    const byId = new Map(targets.map((row) => [row.id, row]));

    let ownersAfter = await countOwners(context.organization.id);
    for (const change of parsed.data.changes) {
      const target = byId.get(change.memberId);
      if (!target) {
        return { success: false, error: t("memberNotFound") };
      }
      const wasOwner = target.role === "owner";
      const willOwner = change.role === "owner";
      if (target.id !== context.membership.id) {
        const targetPrivilegeError = await manageMemberRolePrivilegeError(
          context,
          target.role,
          target.userId,
        );
        if (targetPrivilegeError) {
          return { success: false, error: targetPrivilegeError };
        }
      }
      if (target.id === context.membership.id && wasOwner && !willOwner) {
        return { success: false, error: t("cannotRemoveOwnOwnerRole") };
      }
      if (wasOwner && !willOwner) ownersAfter -= 1;
      if (!wasOwner && willOwner) ownersAfter += 1;
    }
    if (ownersAfter < 1) {
      return { success: false, error: t("workspaceMustKeepOwner") };
    }

    const changed = parsed.data.changes.filter(
      (change) => byId.get(change.memberId)?.role !== change.role,
    );
    await db.transaction(async (tx) => {
      for (const change of changed) {
        await tx
          .update(authMembers)
          .set({ role: change.role })
          .where(eq(authMembers.id, change.memberId));
      }
    });
    await Promise.all(
      changed.map((change) =>
        logAuditEvent({
          workspaceId: context.organization.id,
          actorId: context.user.id,
          actorEmail: context.user.email,
          action: "member.role_changed",
          resourceType: "member",
          resourceId: change.memberId,
          severity: "warning",
          metadata: { newRole: change.role },
        }),
      ),
    );

    revalidatePath("/settings/members");
    return { success: true };
  } catch (error) {
    log.error(error, "updateMemberRolesAction failed");
    return {
      success: false,
      error: t("unableToUpdateRoles"),
    };
  }
}

export async function updateMemberAccessAction(input: {
  memberId: string;
  department?: string | null;
  region?: string | null;
  team?: string | null;
  managerMemberId?: string | null;
  status: "active" | "inactive" | "suspended";
}): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    await assertNotDemoOutsideSandbox();
    const context = await requirePermission("members:edit");
    const parsed = updateMemberAccessSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: t("invalidMemberAccessProfile") };
    const [target] = await db.select({ id: authMembers.id, userId: authMembers.userId, role: authMembers.role, status: authMembers.status }).from(authMembers).where(and(eq(authMembers.id, parsed.data.memberId), eq(authMembers.organizationId, context.organization.id))).limit(1);
    if (!target) return { success: false, error: t("memberNotFound") };
    const targetPrivilegeError = await manageMemberRolePrivilegeError(context, target.role, target.userId);
    if (targetPrivilegeError) return { success: false, error: targetPrivilegeError };
    if (target.userId === context.user.id && parsed.data.status !== "active") return { success: false, error: t("cannotDeactivateOwnMembership") };
    if (isOwnerRole(target.role) && parsed.data.status !== "active" && !isOwnerRole(context.roleKey)) return { success: false, error: t("onlyOwnerCanSuspendOwner") };
    const managerMemberId = parsed.data.managerMemberId ?? null;
    if (managerMemberId) {
      if (managerMemberId === target.id) return { success: false, error: t("cannotManageSelf") };
      const [manager] = await db.select({ id: authMembers.id }).from(authMembers).where(and(eq(authMembers.id, managerMemberId), eq(authMembers.organizationId, context.organization.id), eq(authMembers.status, "active"))).limit(1);
      if (!manager) return { success: false, error: t("managerMustBeActive") };
    }
    await db.update(authMembers).set({ department: parsed.data.department?.trim() || null, region: parsed.data.region?.trim() || null, team: parsed.data.team?.trim() || null, managerMemberId, status: parsed.data.status, updatedAt: new Date(), ...(parsed.data.status === target.status ? {} : { leftOrgChartAt: null }) }).where(eq(authMembers.id, target.id));
    if (parsed.data.status !== "active") await db.delete(authSessions).where(eq(authSessions.userId, target.userId));
    await logAuditEvent({ workspaceId: context.organization.id, actorId: context.user.id, actorEmail: context.user.email, action: "member.access_profile_changed", resourceType: "member", resourceId: target.id, severity: parsed.data.status === "active" ? "info" : "warning", metadata: { department: parsed.data.department ?? null, region: parsed.data.region ?? null, team: parsed.data.team ?? null, managerMemberId, status: parsed.data.status } });
    revalidatePath("/settings/members");
    return { success: true };
  } catch (error) {
    log.error(error, "updateMemberAccessAction failed");
    return { success: false, error: t("unableToUpdateMemberAccess") };
  }
}

export async function removeWorkspaceMemberAction(
  _previousState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const context = await requirePermission("members:remove");
    const parsed = removeMemberSchema.safeParse({
      memberId: formData.get("memberId"),
    });

    if (!parsed.success) {
      return { success: false, error: t("invalidMember") };
    }

    const [targetMember] = await db
      .select({
        id: authMembers.id,
        userId: authMembers.userId,
        role: authMembers.role,
      })
      .from(authMembers)
      .where(
        and(
          eq(authMembers.id, parsed.data.memberId),
          eq(authMembers.organizationId, context.organization.id),
        ),
      )
      .limit(1);

    if (!targetMember) {
      return { success: false, error: t("memberNotFound") };
    }

    const targetPrivilegeError = await manageMemberRolePrivilegeError(
      context,
      targetMember.role,
      targetMember.userId,
    );
    if (targetPrivilegeError) {
      return { success: false, error: targetPrivilegeError };
    }

    if (targetMember.userId === context.user.id) {
      return { success: false, error: t("cannotRemoveYourself") };
    }

    if (isOwnerRole(targetMember.role) && !isOwnerRole(context.roleKey)) {
      return { success: false, error: t("onlyOwnerCanRemoveOwner") };
    }

    if (
      isOwnerRole(targetMember.role) &&
      (await countOwners(context.organization.id)) <= 1
    ) {
      return { success: false, error: t("workspaceMustKeepOwner") };
    }

    await db.delete(authMembers).where(eq(authMembers.id, targetMember.id));

    await logAuditEvent({
      workspaceId: context.organization.id,
      actorId: context.user.id,
      actorEmail: context.user.email,
      action: "member.removed",
      resourceType: "member",
      resourceId: targetMember.id,
      severity: "warning",
      metadata: { userId: targetMember.userId, role: targetMember.role },
    });
    revalidatePath("/settings");
    return { success: true };
  } catch (error) {
    log.error(error, "removeWorkspaceMemberAction failed");
    return {
      success: false,
      error: t("unableToRemoveMember"),
    };
  }
}

const pendingInvitations = (organizationId: string) =>
  and(eq(invitation.organizationId, organizationId), eq(invitation.status, "pending"));

/**
 * Send pending invitations again and push their expiry out another 7 days: how
 * many there were, and how many emails left. Whoever has left the org chart
 * since gets none, as they could not accept it.
 */
async function resendInvitations(
  context: WorkspaceContext,
  invitationIds: string[],
): Promise<{ found: number; sent: number; offChart: number }> {
  const invites = await db
    .select({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      personId: orgPeople.id,
      personName: orgPeople.name,
      personActive: orgPeople.active,
    })
    .from(invitation)
    .leftJoin(orgPeople, eq(orgPeople.id, invitation.orgPersonId))
    .where(
      and(pendingInvitations(context.organization.id), inArray(invitation.id, invitationIds)),
    );

  let sent = 0;
  let offChart = 0;
  for (const { personId, personName, personActive, ...invite } of invites) {
    if (personId && !personActive) {
      offChart += 1;
      continue;
    }
    await db
      .update(invitation)
      .set({ expiresAt: addDays(new Date(), 7) })
      .where(eq(invitation.id, invite.id));
    const delivered = await sendInvitationEmail(context, {
      ...invite,
      role: invite.role ?? "recruiter",
      person: personId && personName ? { id: personId, name: personName } : undefined,
    });
    if (!delivered) continue;
    sent += 1;
    await logAuditEvent({
      workspaceId: context.organization.id,
      actorId: context.user.id,
      actorEmail: context.user.email,
      action: "member.invitation_resent",
      severity: "info",
      metadata: { invitationId: invite.id, email: invite.email },
    });
  }
  return { found: invites.length, sent, offChart };
}

/** Resend a pending invitation email and push its expiry out another 7 days. */
export async function resendWorkspaceInvitationAction(
  invitationId: string,
): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const context = await requirePermission("members:invite");
    const { found, sent, offChart } = await resendInvitations(context, [invitationId]);
    if (!found) return { success: false, error: t("invitationNotFound") };
    if (offChart) return { success: false, error: t("personNotOnChart") };
    if (!sent) return { success: false, error: t("invitationEmailNotSent") };
    revalidatePath("/settings");
    return { success: true };
  } catch (error) {
    log.error(error, "resendWorkspaceInvitationAction failed");
    return { success: false, error: t("unableToResendInvitation") };
  }
}

/**
 * Resend several pending invitations, up to {@link INVITE_BATCH} at a time.
 * Whoever answered in the meantime is left alone.
 */
export async function resendWorkspaceInvitationsAction(
  invitationIds: string[],
): Promise<ActionResult & { sent?: number; failed?: number }> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const context = await requirePermission("members:invite");
    const parsed = z
      .array(z.string().trim().min(1).max(200))
      .min(1)
      .max(INVITE_BATCH)
      .safeParse(invitationIds);
    if (!parsed.success) return { success: false, error: t("invalidInviteData") };
    const { found, sent } = await resendInvitations(context, parsed.data);
    return { success: true, sent, failed: found - sent };
  } catch (error) {
    log.error(error, "resendWorkspaceInvitationsAction failed");
    return { success: false, error: t("unableToResendInvitation") };
  }
}

export async function cancelWorkspaceInvitationAction(
  invitationId: string,
): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const context = await requirePermission("members:invite");

    await db
      .update(invitation)
      .set({ status: "canceled" })
      .where(
        and(
          eq(invitation.id, invitationId),
          eq(invitation.organizationId, context.organization.id),
          eq(invitation.status, "pending"),
        ),
      );

    await logAuditEvent({
      workspaceId: context.organization.id,
      actorId: context.user.id,
      actorEmail: context.user.email,
      action: "member.invitation_canceled",
      severity: "info",
      metadata: { invitationId },
    });
    revalidatePath("/settings");
    return { success: true };
  } catch (error) {
    log.error(error, "cancelWorkspaceInvitationAction failed");
    return {
      success: false,
      error:
        t("unableToCancelInvitation"),
    };
  }
}

export async function acceptWorkspaceInvitationAction(
  invitationId: string,
): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const requestHeaders = await headers();
    const session = await auth.api.getSession({ headers: requestHeaders });

    if (!session) {
      return { success: false, error: t("mustSignInFirst") };
    }

    const normalizedEmail = session.user.email.trim().toLowerCase();

    type Link = Parameters<typeof linkInvitedPerson>[1];
    const { link, ...result } = await db.transaction<ActionResult & { link?: Link }>(async (tx) => {
      const [targetInvitation] = await tx
        .select({
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          status: invitation.status,
          expiresAt: invitation.expiresAt,
          organizationId: invitation.organizationId,
          personId: invitation.orgPersonId,
        })
        .from(invitation)
        .where(eq(invitation.id, invitationId))
        .limit(1);

      if (!targetInvitation) {
        return { success: false, error: t("invitationNotFound") };
      }

      if (targetInvitation.status !== "pending") {
        return { success: false, error: t("invitationNoLongerPending") };
      }

      if (targetInvitation.expiresAt < new Date()) {
        return { success: false, error: t("invitationExpired") };
      }

      if (targetInvitation.email.trim().toLowerCase() !== normalizedEmail) {
        return {
          success: false,
          error: t("invitationDifferentEmail"),
        };
      }

      const role = targetInvitation.role ?? "recruiter";

      if (!(await isAssignableRole(targetInvitation.organizationId, role))) {
        return { success: false, error: t("invitationRoleMissing") };
      }

      // Made for someone on the org chart who has left it since.
      const { personId } = targetInvitation;
      if (personId) {
        const [person] = await tx
          .select({ active: orgPeople.active })
          .from(orgPeople)
          .where(eq(orgPeople.id, personId))
          .limit(1);
        if (!person?.active) return { success: false, error: t("invitationPersonLeft") };
      }

      // Reaching this point means the caller presented the invitation id
      // (delivered only inside the invitation email) for a pending invitation
      // addressed to their account email, which is proof of mailbox control.
      // Mark the address verified so an account created by someone who merely
      // knew the email (and never proved it) is verified only by this proof,
      // and so a later sign-in does not depend on a separate verification mail.
      if (!session.user.emailVerified) {
        await tx
          .update(authUsers)
          .set({ emailVerified: true, updatedAt: new Date() })
          .where(eq(authUsers.id, session.user.id));
      }

      // Already a member: keep the current role. Role changes for existing
      // members belong to the members UI (last-owner / self-demote guards),
      // not to invitation accept — still consume the invitation and land in
      // the workspace so the flow completes.
      const [existingMembership] = await tx
        .select({ id: authMembers.id })
        .from(authMembers)
        .where(
          and(
            eq(authMembers.organizationId, targetInvitation.organizationId),
            eq(authMembers.userId, session.user.id),
          ),
        )
        .limit(1);

      const memberId = existingMembership?.id ?? crypto.randomUUID();
      if (!existingMembership) {
        await tx.insert(authMembers).values({
          id: memberId,
          organizationId: targetInvitation.organizationId,
          userId: session.user.id,
          role,
          createdAt: new Date(),
        });
      }

      const [acceptedMember] = await tx
        .select({ id: authMembers.id })
        .from(authMembers)
        .where(
          and(
            eq(authMembers.organizationId, targetInvitation.organizationId),
            eq(authMembers.userId, session.user.id),
          ),
        )
        .limit(1);

      await provisionMemberSenderIdentity(tx, {
        organizationId: targetInvitation.organizationId,
        memberId: acceptedMember?.id ?? memberId,
        userId: session.user.id,
        name: session.user.name,
      });

      const link = personId
        ? {
            workspaceId: targetInvitation.organizationId,
            personId,
            memberId: acceptedMember?.id ?? memberId,
          }
        : undefined;
      const linked = link ? await linkInvitedPerson(tx, link) : false;

      await tx
        .update(invitation)
        .set({ status: "accepted" })
        .where(eq(invitation.id, targetInvitation.id));

      await tx
        .update(authSessions)
        .set({
          activeOrganizationId: targetInvitation.organizationId,
          updatedAt: new Date(),
        })
        .where(eq(authSessions.token, session.session.token));

      return {
        success: true,
        organizationId: targetInvitation.organizationId,
        ...(linked ? { link } : {}),
      };
    });
    if (link) {
      await logPersonMemberChange(
        {
          workspaceId: link.workspaceId,
          actorId: session.user.id,
          actorEmail: session.user.email,
        },
        link.personId,
        { memberId: link.memberId, previousMemberId: null, via: "invitation" },
      );
    }

    revalidatePath("/dashboard");
    revalidatePath("/settings");
    return result;
  } catch (error) {
    log.error(error, "acceptWorkspaceInvitationAction failed");
    return {
      success: false,
      error:
        t("unableToAcceptInvitation"),
    };
  }
}

export async function leaveWorkspaceAction(): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const context = await getWorkspaceContext();

    if (
      context.role === "owner" &&
      (await countOwners(context.organization.id)) <= 1
    ) {
      return { success: false, error: t("workspaceMustKeepOwner") };
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(authMembers)
        .where(
          and(
            eq(authMembers.organizationId, context.organization.id),
            eq(authMembers.userId, context.user.id),
          ),
        );

      await tx
        .update(authSessions)
        .set({
          activeOrganizationId: null,
          updatedAt: new Date(),
        })
        .where(eq(authSessions.token, context.session.token));
    });

    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    log.error(error, "leaveWorkspaceAction failed");
    return {
      success: false,
      error: t("unableToLeaveWorkspace"),
    };
  }
}

// ── Shareable invite link ──────────────────────────────────────────────────
// Anyone with the token can join the workspace with the configured role. The
// token is a random url-safe id stored on workspace_settings; rotating it
// invalidates every previously shared URL.

type InviteLinkResult = {
  success: boolean;
  error?: string;
  token?: string | null;
  enabled?: boolean;
  role?: string;
};

async function readInviteLink(organizationId: string) {
  const [row] = await db
    .select({
      token: workspaceSettings.inviteLinkToken,
      role: workspaceSettings.inviteLinkRole,
      enabled: workspaceSettings.inviteLinkEnabled,
    })
    .from(workspaceSettings)
    .where(eq(workspaceSettings.organizationId, organizationId))
    .limit(1);
  return row ?? null;
}

const inviteLinkRoleSchema = z.object({ role: z.string().trim().min(1) });

/** Enable (and mint a token if missing) the shareable invite link. */
export async function enableInviteLinkAction(
  _previousState: InviteLinkResult,
  formData: FormData,
): Promise<InviteLinkResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const context = await requirePermission("invite_links:manage");

    const parsed = inviteLinkRoleSchema.safeParse({ role: formData.get("role") });
    if (!parsed.success) {
      return { success: false, error: t("invalidRole") };
    }
    if (isOwnerRole(parsed.data.role)) {
      return { success: false, error: t("inviteOwnerBlocked") };
    }
    if (!(await isAssignableRole(context.organization.id, parsed.data.role))) {
      return { success: false, error: t("unknownRole") };
    }

    const privilegeError = await assignRolePrivilegeError(
      context,
      parsed.data.role,
    );
    if (privilegeError) {
      return { success: false, error: privilegeError };
    }

    const existing = await readInviteLink(context.organization.id);
    const token = existing?.token ?? crypto.randomBytes(18).toString("base64url");

    await db
      .insert(workspaceSettings)
      .values({
        organizationId: context.organization.id,
        inviteLinkToken: token,
        inviteLinkRole: parsed.data.role,
        inviteLinkEnabled: true,
      })
      .onConflictDoUpdate({
        target: workspaceSettings.organizationId,
        set: {
          inviteLinkToken: token,
          inviteLinkRole: parsed.data.role,
          inviteLinkEnabled: true,
          updatedAt: new Date(),
        },
      });

    await logAuditEvent({
      workspaceId: context.organization.id,
      actorId: context.user.id,
      actorEmail: context.user.email,
      action: "member.invited",
      severity: "info",
      metadata: { inviteLink: "enabled", role: parsed.data.role },
    });
    revalidatePath("/settings");
    return { success: true, token, enabled: true, role: parsed.data.role };
  } catch (error) {
    log.error(error, "enableInviteLinkAction failed");
    return { success: false, error: t("unableToUpdateInviteLink") };
  }
}

/** Disable the shareable link (keeps the token so re-enabling reuses it). */
export async function disableInviteLinkAction(): Promise<InviteLinkResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const context = await requirePermission("invite_links:manage");
    await db
      .insert(workspaceSettings)
      .values({
        organizationId: context.organization.id,
        inviteLinkEnabled: false,
      })
      .onConflictDoUpdate({
        target: workspaceSettings.organizationId,
        set: { inviteLinkEnabled: false, updatedAt: new Date() },
      });
    revalidatePath("/settings");
    return { success: true, enabled: false };
  } catch (error) {
    log.error(error, "disableInviteLinkAction failed");
    return { success: false, error: t("unableToDisableInviteLink") };
  }
}

/** Mint a fresh token, invalidating all previously shared URLs. */
export async function rotateInviteLinkAction(): Promise<InviteLinkResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const context = await requirePermission("invite_links:manage");

    // Rotating re-enables the link at its stored role, so the caller must be
    // allowed to hand out that role (same rule as enabling the link).
    const existingLink = await readInviteLink(context.organization.id);
    const storedRole = existingLink?.role ?? "recruiter";
    if (isOwnerRole(storedRole)) {
      return { success: false, error: t("inviteOwnerBlocked") };
    }
    const privilegeError = await assignRolePrivilegeError(context, storedRole);
    if (privilegeError) {
      return { success: false, error: privilegeError };
    }

    const token = crypto.randomBytes(18).toString("base64url");
    await db
      .insert(workspaceSettings)
      .values({
        organizationId: context.organization.id,
        inviteLinkToken: token,
        inviteLinkEnabled: true,
      })
      .onConflictDoUpdate({
        target: workspaceSettings.organizationId,
        set: {
          inviteLinkToken: token,
          inviteLinkEnabled: true,
          updatedAt: new Date(),
        },
      });
    revalidatePath("/settings");
    return { success: true, token, enabled: true };
  } catch (error) {
    log.error(error, "rotateInviteLinkAction failed");
    return { success: false, error: t("unableToRotateInviteLink") };
  }
}

/** Accept a shareable invite link: current session joins with the link role. */
export async function joinViaInviteLinkAction(
  token: string,
): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const requestHeaders = await headers();
    const session = await auth.api.getSession({ headers: requestHeaders });
    if (!session) {
      return { success: false, error: t("mustSignInFirst") };
    }

    const cleaned = token.trim();
    if (!cleaned) {
      return { success: false, error: t("invalidInviteLink") };
    }

    const [ws] = await db
      .select({
        organizationId: workspaceSettings.organizationId,
        role: workspaceSettings.inviteLinkRole,
        enabled: workspaceSettings.inviteLinkEnabled,
      })
      .from(workspaceSettings)
      .where(eq(workspaceSettings.inviteLinkToken, cleaned))
      .limit(1);

    if (!ws || !ws.enabled) {
      return { success: false, error: t("inviteLinkInactive") };
    }

    const role = ws.role ?? "recruiter";
    if (!(await isAssignableRole(ws.organizationId, role))) {
      return { success: false, error: t("inviteLinkRoleMissing") };
    }

    const joinedMemberId = crypto.randomUUID();
    // Existing members keep their role: the link only ever adds new people.
    const inserted = await db
      .insert(authMembers)
      .values({
        id: joinedMemberId,
        organizationId: ws.organizationId,
        userId: session.user.id,
        role,
        createdAt: new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: authMembers.id });

    const [joinedMember] = await db
      .select({ id: authMembers.id })
      .from(authMembers)
      .where(
        and(
          eq(authMembers.organizationId, ws.organizationId),
          eq(authMembers.userId, session.user.id),
        ),
      )
      .limit(1);

    await provisionMemberSenderIdentity(db, {
      organizationId: ws.organizationId,
      memberId: joinedMember?.id ?? joinedMemberId,
      userId: session.user.id,
      name: session.user.name,
    });

    if (inserted.length > 0) {
      await logAuditEvent({
        workspaceId: ws.organizationId,
        actorId: session.user.id,
        actorEmail: session.user.email,
        action: "member.joined",
        resourceType: "member",
        resourceId: joinedMemberId,
        severity: "info",
        metadata: { via: "invite_link", role },
      });
    }

    return { success: true, organizationId: ws.organizationId };
  } catch (error) {
    log.error(error, "joinViaInviteLinkAction failed");
    return { success: false, error: t("unableToJoinWorkspace") };
  }
}

// ─── Owner-only member account management ─────────────────────────────────────
// Resetting a password or editing another person's profile is a high-trust
// action, so it is gated strictly on the built-in owner role (never a grantable
// permission) to avoid an admin or custom role escalating into account takeover.

function setMemberPasswordSchema(t: ServerTranslator) {
  return z.object({
  memberId: z.string().trim().min(1),
  password: z.string().min(8, t("passwordMinLength")),
  });
}

function editMemberProfileSchema(t: ServerTranslator) {
  return z.object({
  memberId: z.string().trim().min(1),
  name: z.string().trim().min(1, t("nameRequired")).max(120),
  jobTitle: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(60).optional(),
  location: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(2000).optional(),
  linkedinUrl: z.string().trim().max(2048).optional(),
  githubUrl: z.string().trim().max(2048).optional(),
  websiteUrl: z.string().trim().max(2048).optional(),
  email: z.string().trim().email(t("enterValidEmail")).max(320),
  });
}

/** Resolve the target member within the actor's workspace, enforcing that the
 *  actor is an owner. Returns the member's userId or an error result. */
async function requireOwnerActingOnMember(
  memberId: string,
  t: ServerTranslator,
): Promise<
  | { ok: true; workspaceId: string; actorId: string; targetUserId: string; targetRole: string }
  | { ok: false; error: string }
> {
  const context = await getWorkspaceContext();
  if (!isOwnerRole(context.roleKey)) {
    return { ok: false, error: t("onlyOwnerCanDoThis") };
  }

  const [target] = await db
    .select({ userId: authMembers.userId, role: authMembers.role })
    .from(authMembers)
    .where(
      and(
        eq(authMembers.id, memberId),
        eq(authMembers.organizationId, context.organization.id),
      ),
    )
    .limit(1);

  if (!target) return { ok: false, error: t("memberNotFound") };

  const targetPrivilegeError = await manageMemberRolePrivilegeError(
    context,
    target.role,
    target.userId,
  );
  if (targetPrivilegeError) return { ok: false, error: targetPrivilegeError };

  return {
    ok: true,
    workspaceId: context.organization.id,
    actorId: context.user.id,
    targetUserId: target.userId,
    targetRole: target.role,
  };
}

export async function setMemberPasswordAction(input: {
  memberId: string;
  password: string;
}): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const parsed = setMemberPasswordSchema(t).safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: await issueText(parsed.error.issues[0]?.message, t("invalidPassword")),
      };
    }

    const resolved = await requireOwnerActingOnMember(parsed.data.memberId, t);
    if (!resolved.ok) return { success: false, error: resolved.error };

    if (resolved.targetUserId === resolved.actorId) {
      return {
        success: false,
        error: t("ownPasswordInSettings"),
      };
    }

    const { hashPassword } = await import("better-auth/crypto");
    const passwordHash = await hashPassword(parsed.data.password);

    // Update the credential account, or create one if the member only ever
    // signed in via OAuth/passkey and has no password yet.
    const [credential] = await db
      .select({ id: authAccounts.id })
      .from(authAccounts)
      .where(
        and(
          eq(authAccounts.userId, resolved.targetUserId),
          eq(authAccounts.providerId, "credential"),
        ),
      )
      .limit(1);

    if (credential) {
      await db
        .update(authAccounts)
        .set({ password: passwordHash, updatedAt: new Date() })
        .where(eq(authAccounts.id, credential.id));
    } else {
      await db.insert(authAccounts).values({
        id: crypto.randomUUID(),
        accountId: resolved.targetUserId,
        providerId: "credential",
        userId: resolved.targetUserId,
        password: passwordHash,
      });
    }

    // Force re-authentication everywhere: existing sessions must not survive an
    // owner-initiated password change.
    await db
      .delete(authSessions)
      .where(eq(authSessions.userId, resolved.targetUserId));

    await logAuditEvent({
      workspaceId: resolved.workspaceId,
      actorId: resolved.actorId,
      action: "member.password_reset",
      resourceType: "member",
      resourceId: parsed.data.memberId,
      severity: "warning",
      metadata: { targetUserId: resolved.targetUserId },
    });

    revalidatePath("/settings/members");
    return { success: true };
  } catch (error) {
    log.error(error, "setMemberPasswordAction failed");
    return { success: false, error: t("unableToResetPassword") };
  }
}

export async function editMemberProfileAction(input: {
  memberId: string;
  name: string;
  jobTitle?: string;
  phone?: string;
  location?: string;
  bio?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  websiteUrl?: string;
  email: string;
}): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const parsed = editMemberProfileSchema(t).safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: await issueText(parsed.error.issues[0]?.message, t("invalidProfile")),
      };
    }

    const resolved = await requireOwnerActingOnMember(parsed.data.memberId, t);
    if (!resolved.ok) return { success: false, error: resolved.error };

    const nextEmail = parsed.data.email.toLowerCase();

    // Email is a login credential: guard uniqueness before writing.
    const [current] = await db
      .select({ email: authUsers.email })
      .from(authUsers)
      .where(eq(authUsers.id, resolved.targetUserId))
      .limit(1);

    const emailChanged = Boolean(
      current && current.email.toLowerCase() !== nextEmail,
    );

    if (emailChanged) {
      const [clash] = await db
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(eq(authUsers.email, nextEmail))
        .limit(1);
      if (clash && clash.id !== resolved.targetUserId) {
        return { success: false, error: t("emailAlreadyInUse") };
      }
    }

    await db
      .update(authUsers)
      .set({
        name: parsed.data.name,
        email: nextEmail,
        // A new login email starts unverified.
        ...(emailChanged ? { emailVerified: false } : {}),
        jobTitle: parsed.data.jobTitle || null,
        phone: parsed.data.phone || null,
        location: parsed.data.location || null,
        bio: parsed.data.bio || null,
        linkedinUrl: parsed.data.linkedinUrl || null,
        githubUrl: parsed.data.githubUrl || null,
        websiteUrl: parsed.data.websiteUrl || null,
        updatedAt: new Date(),
      })
      .where(eq(authUsers.id, resolved.targetUserId));

    await logAuditEvent({
      workspaceId: resolved.workspaceId,
      actorId: resolved.actorId,
      action: "member.profile_edited",
      resourceType: "member",
      resourceId: parsed.data.memberId,
      severity: "info",
      metadata: {
        targetUserId: resolved.targetUserId,
        emailChanged,
      },
    });

    revalidatePath("/settings/members");
    return { success: true };
  } catch (error) {
    log.error(error, "editMemberProfileAction failed");
    return { success: false, error: t("unableToUpdateProfile") };
  }
}

function createMemberSchema(t: ServerTranslator) {
  return z.object({
  name: z.string().trim().min(1, t("nameRequired")).max(120),
  email: z.string().trim().email(t("enterValidEmail")).max(320),
  role: z.string().trim().min(1),
  password: z.string().min(8, t("passwordMinLength")),
  image: z
    .string()
    .trim()
    .max(2048)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null)),
  jobTitle: z.string().trim().max(120).optional(),
  });
}

/**
 * Owner-only: provision a member account directly (no invite email). The owner
 * sets a temporary password; `mustChangePassword` forces the member to pick a
 * new one on first sign-in so the owner never retains a working credential.
 * Gated on the built-in owner role, never a grantable permission.
 */
export async function createMemberAction(input: {
  name: string;
  email: string;
  role: string;
  password: string;
  image?: string;
  jobTitle?: string;
}): Promise<ActionResult> {
  const t = await getTranslations("server.workspaces.actions");
  try {
    assertNotDemo();
    const context = await getWorkspaceContext();
    if (!isOwnerRole(context.roleKey)) {
      return { success: false, error: t("onlyOwnerCanDoThis") };
    }

    const parsed = createMemberSchema(t).safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: await issueText(parsed.error.issues[0]?.message, t("invalidMember")),
      };
    }

    const email = parsed.data.email.toLowerCase();

    if (!(await isAssignableRole(context.organization.id, parsed.data.role))) {
      return { success: false, error: t("roleNoLongerExists") };
    }
    // Provisioning an owner would let an owner mint co-owners silently; keep the
    // owner role invite/promote-only.
    if (isOwnerRole(parsed.data.role)) {
      return { success: false, error: t("ownersCannotBeCreatedHere") };
    }

    if (await getAuthUserByEmail(email)) {
      return {
        success: false,
        error: t("userAlreadyExists"),
      };
    }

    const { hashPassword } = await import("better-auth/crypto");
    const passwordHash = await hashPassword(parsed.data.password);

    const userId = crypto.randomUUID();
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx.insert(authUsers).values({
        id: userId,
        name: parsed.data.name,
        email,
        emailVerified: true,
        image: parsed.data.image,
        jobTitle: parsed.data.jobTitle || null,
        mustChangePassword: true,
        // Owner-provisioned accounts skip the personal onboarding flow.
        onboardingCompletedAt: now,
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(authAccounts).values({
        id: crypto.randomUUID(),
        accountId: userId,
        providerId: "credential",
        userId,
        password: passwordHash,
      });

      const memberId = crypto.randomUUID();
      await tx.insert(authMembers).values({
        id: memberId,
        organizationId: context.organization.id,
        userId,
        role: parsed.data.role,
        createdAt: now,
      });

      await provisionMemberSenderIdentity(tx, {
        organizationId: context.organization.id,
        memberId,
        userId,
        name: parsed.data.name,
      });
    });

    await logAuditEvent({
      workspaceId: context.organization.id,
      actorId: context.user.id,
      actorEmail: context.user.email,
      action: "member.created",
      resourceType: "member",
      resourceId: userId,
      severity: "warning",
      metadata: { email, role: parsed.data.role },
    });

    revalidatePath("/settings/members");
    return { success: true };
  } catch (error) {
    log.error(error, "createMemberAction failed");
    return { success: false, error: t("unableToCreateMember") };
  }
}
