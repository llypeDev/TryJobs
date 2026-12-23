"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";

import { db, workspaceSettings } from "@tryjobs/db";

import { requirePermission } from "@/features/workspaces/permissions-server";
import { logAuditEvent } from "@/lib/audit-log";

import { ORG_CHART_PATH } from "./href";
import { orgLevelsVersion } from "./levels";
import {
  ORG_LEVEL_LIMIT,
  hasRepeatedLevelName,
  orgLevelsSchema,
  type OrgLevel,
  type OrgLevelActionResult,
  type OrgLevelFailureCode,
} from "./levels-shared";

const refuse = (code: OrgLevelFailureCode): OrgLevelActionResult => ({ ok: false, code });

/**
 * Save the levels of the org chart, all of them, in the order they are shown.
 * `levels: null` drops the workspace's own list and brings the suggested one
 * back. `version` is the list the editor started from: when someone else has
 * saved since, nothing is written, so an old tab never undoes their work.
 */
export async function saveOrgLevelsAction(input: {
  levels: unknown;
  version: string;
}): Promise<OrgLevelActionResult> {
  let context;
  try {
    context = await requirePermission("org_tags:manage");
  } catch {
    return refuse("notPermitted");
  }
  let levels: OrgLevel[] | null = null;
  if (input?.levels !== null) {
    if (Array.isArray(input?.levels) && input.levels.length > ORG_LEVEL_LIMIT) {
      return refuse("tooManyLevels");
    }
    const parsed = orgLevelsSchema.safeParse(input?.levels);
    if (!parsed.success) return refuse("invalidInput");
    if (hasRepeatedLevelName(parsed.data)) return refuse("nameTaken");
    levels = parsed.data;
  }

  const workspaceId = context.organization.id;
  const saved = await db.transaction(async (tx) => {
    await tx
      .insert(workspaceSettings)
      .values({ organizationId: workspaceId })
      .onConflictDoNothing({ target: workspaceSettings.organizationId });
    const [current] = await tx
      .select({ levels: workspaceSettings.orgChartLevels })
      .from(workspaceSettings)
      .where(eq(workspaceSettings.organizationId, workspaceId))
      .for("update");
    if (orgLevelsVersion(current?.levels) !== input.version) return false;
    await tx
      .update(workspaceSettings)
      .set({ orgChartLevels: levels, updatedAt: new Date() })
      .where(eq(workspaceSettings.organizationId, workspaceId));
    return true;
  });
  if (!saved) return refuse("changedMeanwhile");

  await logAuditEvent({
    workspaceId,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: levels ? "org_chart.levels_updated" : "org_chart.levels_reset",
    resourceType: "org_chart",
    resourceId: workspaceId,
    metadata: levels ? { levels: levels.map((level) => level.name).join(", ") } : undefined,
  });
  revalidatePath(ORG_CHART_PATH);
  return { ok: true };
}
