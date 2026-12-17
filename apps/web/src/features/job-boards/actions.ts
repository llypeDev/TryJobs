"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db, jobBoardSettings } from "@tryjobs/db";

import { assertNotDemo } from "@/features/demo/assert-not-demo";
import { requirePermission } from "@/features/workspaces/permissions-server";
import { issueText } from "@/i18n/error-text";
import { getTranslations } from "@/i18n/server";
import { logAuditEvent } from "@/lib/audit-log";

import { getJobBoard, type JobBoardField } from "./catalog";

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
