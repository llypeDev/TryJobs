"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db, workspaceSettings } from "@tryjobs/db";

import { assertNotDemo } from "@/features/demo/assert-not-demo";
import { detachLinkedInFromGenericFeed } from "@/features/job-boards/data";
import { requirePermission } from "@/features/workspaces/permissions-server";
import { getTranslations } from "@/i18n/server";
import { logAuditEvent } from "@/lib/audit-log";
import { issueText } from "@/i18n/error-text";

export type JobFeedSettingsResult = { ok: boolean; error?: string };

type Translate = (key: string) => string;

function settingsSchema(t: Translate) {
  return z.object({
    enabled: z.boolean(),
    contactEmail: z
      .string()
      .trim()
      .max(320)
      .transform((value) => value.toLowerCase())
      .refine((value) => value === "" || z.string().email().safeParse(value).success, t("invalidEmail")),
  });
}

/**
 * Turn the generic XML job feed on or off and set the contact email it
 * carries. Feeds only ever list open, published jobs.
 */
export async function saveJobFeedSettingsAction(input: {
  enabled: boolean;
  contactEmail: string;
}): Promise<JobFeedSettingsResult> {
  assertNotDemo();
  const context = await requirePermission("integrations:manage");
  const t = await getTranslations("server.jobFeeds.actions");
  const parsed = settingsSchema(t).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: await issueText(parsed.error.issues[0]?.message, t("invalidInput")) };
  }

  const set = {
    jobFeedsEnabled: parsed.data.enabled,
    jobFeedContactEmail: parsed.data.contactEmail || null,
    updatedAt: new Date(),
  };
  await db.transaction(async (tx) => {
    await detachLinkedInFromGenericFeed(context.organization.id, tx);
    await tx
      .insert(workspaceSettings)
      .values({ organizationId: context.organization.id, ...set })
      .onConflictDoUpdate({ target: workspaceSettings.organizationId, set });
  });

  await logAuditEvent({
    workspaceId: context.organization.id,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "integrations.job_feeds_updated",
    resourceType: "workspace",
    resourceId: context.organization.id,
    metadata: {
      enabled: parsed.data.enabled,
      hasContactEmail: Boolean(set.jobFeedContactEmail),
    },
  });

  revalidatePath("/settings/integrations");
  revalidatePath("/settings/integrations/job-feeds");
  return { ok: true };
}
