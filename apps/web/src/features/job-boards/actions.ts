"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db, jobBoardSettings } from "@tryjobs/db";

import { assertNotDemo } from "@/features/demo/assert-not-demo";
import { requirePermission } from "@/features/workspaces/permissions-server";
import { issueText } from "@/i18n/error-text";
import { getTranslations } from "@/i18n/server";
import { logAuditEvent } from "@/lib/audit-log";
import { encryptSecret, isEncryptionConfigured } from "@/lib/crypto";

import { getJobBoard, type JobBoardField } from "./catalog";
import { getJobBoardSettings } from "./data";

export type JobBoardSettingsResult = { ok: boolean; error?: string };

type Translate = (key: string) => string;

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function settingsSchema(t: Translate) {
  return z.object({
    enabled: z.boolean(),
    contactEmail: z
      .string()
      .trim()
      .max(320)
      .transform((value) => value.toLowerCase())
      .refine((value) => value === "" || z.string().email().safeParse(value).success, t("invalidEmail")),
    companyId: z
      .string()
      .trim()
      .max(20)
      .refine((value) => value === "" || /^\d+$/.test(value), t("invalidCompanyId")),
    accountUrl: z
      .string()
      .trim()
      .max(500)
      .refine((value) => value === "" || isHttpsUrl(value), t("invalidAccountUrl")),
  });
}

const MISSING: Record<JobBoardField, string> = {
  contactEmail: "contactEmailRequired",
  companyId: "companyIdRequired",
  accountUrl: "invalidAccountUrl",
};

/** Turn one job site on or off and save the details it needs. */
export async function saveJobBoardSettingsAction(input: {
  board: string;
  enabled: boolean;
  contactEmail: string;
  companyId: string;
  accountUrl: string;
}): Promise<JobBoardSettingsResult> {
  assertNotDemo();
  const context = await requirePermission("integrations:manage");
  const t = await getTranslations("server.jobBoards.actions");
  const board = getJobBoard(input.board);
  if (!board || board.mode === "automatic") return { ok: false, error: t("invalidInput") };
  const parsed = settingsSchema(t).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: await issueText(parsed.error.issues[0]?.message, t("invalidInput")) };
  }
  const { enabled } = parsed.data;
  if (enabled) {
    const missing = board.required.find((field) => !parsed.data[field]);
    if (missing) return { ok: false, error: t(MISSING[missing]) };
  }

  // Only what this site uses is stored.
  const value = (field: JobBoardField) => (board.fields.includes(field) ? parsed.data[field] || null : null);
  const set = {
    enabled,
    contactEmail: value("contactEmail"),
    companyId: value("companyId"),
    accountUrl: value("accountUrl"),
    updatedAt: new Date(),
  };
  await db
    .insert(jobBoardSettings)
    .values({ workspaceId: context.organization.id, board: board.id, ...set })
    .onConflictDoUpdate({ target: [jobBoardSettings.workspaceId, jobBoardSettings.board], set });

  await logAuditEvent({
    workspaceId: context.organization.id,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "integrations.job_board_updated",
    resourceType: "workspace",
    resourceId: context.organization.id,
    metadata: {
      board: board.id,
      enabled,
      hasContactEmail: Boolean(set.contactEmail),
      hasCompanyId: Boolean(set.companyId),
      hasAccountUrl: Boolean(set.accountUrl),
    },
  });

  revalidatePath("/settings/integrations");
  revalidatePath(`/settings/integrations/${board.id}`);
  return { ok: true };
}

const applySchema = z.object({
  enabled: z.boolean(),
  clientId: z.string().trim().max(200),
  secret: z.string().trim().max(500),
});

/**
 * Turn "apply on the site" on or off for a job site (Indeed Apply, Talent
 * Apply) and store its credentials. A blank secret keeps the stored one, which
 * is never sent back to the browser.
 */
export async function saveJobBoardApplyAction(input: {
  board: string;
  enabled: boolean;
  clientId: string;
  secret: string;
}): Promise<JobBoardSettingsResult> {
  assertNotDemo();
  const context = await requirePermission("integrations:manage");
  const t = await getTranslations("server.jobBoards.actions");
  const board = getJobBoard(input.board);
  const parsed = applySchema.safeParse(input);
  if (!board?.apply || !parsed.success) return { ok: false, error: t("invalidInput") };

  const workspaceId = context.organization.id;
  const current = (await getJobBoardSettings(workspaceId))[board.id];
  const usesCredentials = board.apply === "indeed";
  const clientId = usesCredentials ? parsed.data.clientId || null : null;
  const newSecret = usesCredentials ? parsed.data.secret : "";
  if (newSecret && !isEncryptionConfigured()) return { ok: false, error: t("applyNoEncryption") };
  if (parsed.data.enabled && usesCredentials && (!clientId || !(newSecret || current.applyHasSecret))) {
    return { ok: false, error: t("applyCredentialsRequired") };
  }

  const encrypted = newSecret ? encryptSecret(newSecret) : null;
  const set = {
    applyEnabled: parsed.data.enabled,
    applyClientId: clientId,
    ...(encrypted
      ? { applySecretCiphertext: encrypted.ciphertext, applySecretIv: encrypted.iv, applySecretTag: encrypted.tag }
      : {}),
    updatedAt: new Date(),
  };
  await db
    .insert(jobBoardSettings)
    // A first row keeps what the site already had (the contact email may come from the generic feed).
    .values({ workspaceId, board: board.id, enabled: current.enabled, contactEmail: current.contactEmail, ...set })
    .onConflictDoUpdate({ target: [jobBoardSettings.workspaceId, jobBoardSettings.board], set });

  await logAuditEvent({
    workspaceId,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "integrations.job_board_apply_updated",
    resourceType: "workspace",
    resourceId: workspaceId,
    metadata: {
      board: board.id,
      enabled: parsed.data.enabled,
      hasClientId: Boolean(clientId),
      secretChanged: Boolean(encrypted),
    },
  });

  revalidatePath("/settings/integrations");
  revalidatePath(`/settings/integrations/${board.id}`);
  return { ok: true };
}
