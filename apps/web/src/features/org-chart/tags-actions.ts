"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, inArray, ne, sql } from "drizzle-orm";

import { db, orgPeople, orgPersonTags, orgTags } from "@tryjobs/db";

import { requirePermission } from "@/features/workspaces/permissions-server";
import { logAuditEvent } from "@/lib/audit-log";

import { ORG_CHART_PATH, orgChartId } from "./href";
import { peopleBelowViewer, requireOrgReach } from "./reach";
import {
  ORG_PERSON_TAG_LIMIT,
  ORG_TAG_CATALOG_LIMIT,
  orgTagInputSchema,
  type OrgTagActionResult,
  type OrgTagFailureCode,
} from "./tags-shared";

const refuse = (code: OrgTagFailureCode): OrgTagActionResult => ({ ok: false, code });

async function manager() {
  try {
    return await requirePermission("org_tags:manage");
  } catch {
    return null;
  }
}

async function nameTaken(workspaceId: string, name: string, exceptId?: string) {
  const [row] = await db
    .select({ id: orgTags.id })
    .from(orgTags)
    .where(
      and(
        eq(orgTags.workspaceId, workspaceId),
        sql`lower(${orgTags.name}) = lower(${name})`,
        exceptId ? ne(orgTags.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  return Boolean(row);
}

function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    if ((current as { code?: string }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Add a tag to the workspace's catalog. */
export async function createOrgTagAction(input: unknown): Promise<OrgTagActionResult> {
  const context = await manager();
  if (!context) return refuse("notPermitted");
  const parsed = orgTagInputSchema.safeParse(input);
  if (!parsed.success) return refuse("invalidInput");
  const workspaceId = context.organization.id;

  const [existing] = await db
    .select({ total: count() })
    .from(orgTags)
    .where(eq(orgTags.workspaceId, workspaceId));
  if ((existing?.total ?? 0) >= ORG_TAG_CATALOG_LIMIT) return refuse("catalogFull");
  if (await nameTaken(workspaceId, parsed.data.name)) return refuse("nameTaken");

  let id: string;
  try {
    const [row] = await db
      .insert(orgTags)
      .values({ workspaceId, ...parsed.data, createdById: context.user.id })
      .returning({ id: orgTags.id });
    id = row!.id;
  } catch (error) {
    if (isUniqueViolation(error)) return refuse("nameTaken");
    throw error;
  }
  await logAuditEvent({
    workspaceId,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "org_tag.created",
    resourceType: "org_tag",
    resourceId: id,
    metadata: { name: parsed.data.name, tone: parsed.data.tone },
  });
  revalidatePath(ORG_CHART_PATH);
  return { ok: true };
}

/** Rename a tag, or change what it means and how it is tinted. */
export async function updateOrgTagAction(
  tagId: string,
  input: unknown,
): Promise<OrgTagActionResult> {
  const context = await manager();
  if (!context) return refuse("notPermitted");
  const id = orgChartId(tagId);
  const parsed = orgTagInputSchema.safeParse(input);
  if (!id) return refuse("tagNotFound");
  if (!parsed.success) return refuse("invalidInput");
  const workspaceId = context.organization.id;
  if (await nameTaken(workspaceId, parsed.data.name, id)) return refuse("nameTaken");

  let updated: { id: string }[];
  try {
    updated = await db
      .update(orgTags)
      .set(parsed.data)
      .where(and(eq(orgTags.workspaceId, workspaceId), eq(orgTags.id, id)))
      .returning({ id: orgTags.id });
  } catch (error) {
    if (isUniqueViolation(error)) return refuse("nameTaken");
    throw error;
  }
  if (updated.length === 0) return refuse("tagNotFound");
  await logAuditEvent({
    workspaceId,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "org_tag.updated",
    resourceType: "org_tag",
    resourceId: id,
    metadata: { name: parsed.data.name, tone: parsed.data.tone },
  });
  revalidatePath(ORG_CHART_PATH);
  return { ok: true };
}

/** Archive a tag so it can no longer be given, or bring it back. */
export async function setOrgTagArchivedAction(
  tagId: string,
  archived: boolean,
): Promise<OrgTagActionResult> {
  const context = await manager();
  if (!context) return refuse("notPermitted");
  const id = orgChartId(tagId);
  if (!id) return refuse("tagNotFound");
  const workspaceId = context.organization.id;
  const updated = await db
    .update(orgTags)
    .set({ archived: archived === true })
    .where(and(eq(orgTags.workspaceId, workspaceId), eq(orgTags.id, id)))
    .returning({ id: orgTags.id });
  if (updated.length === 0) return refuse("tagNotFound");
  await logAuditEvent({
    workspaceId,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: archived === true ? "org_tag.archived" : "org_tag.restored",
    resourceType: "org_tag",
    resourceId: id,
  });
  revalidatePath(ORG_CHART_PATH);
  return { ok: true };
}

/** Delete a tag for good. Everyone who carries it loses it. */
export async function deleteOrgTagAction(tagId: string): Promise<OrgTagActionResult> {
  const context = await manager();
  if (!context) return refuse("notPermitted");
  const id = orgChartId(tagId);
  if (!id) return refuse("tagNotFound");
  const workspaceId = context.organization.id;
  const [carried] = await db
    .select({ total: count() })
    .from(orgPersonTags)
    .where(and(eq(orgPersonTags.workspaceId, workspaceId), eq(orgPersonTags.tagId, id)));
  const deleted = await db
    .delete(orgTags)
    .where(and(eq(orgTags.workspaceId, workspaceId), eq(orgTags.id, id)))
    .returning({ name: orgTags.name });
  if (deleted.length === 0) return refuse("tagNotFound");
  await logAuditEvent({
    workspaceId,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "org_tag.deleted",
    resourceType: "org_tag",
    resourceId: id,
    severity: "warning",
    metadata: { name: deleted[0]!.name, peopleCount: carried?.total ?? 0 },
  });
  revalidatePath(ORG_CHART_PATH);
  return { ok: true };
}

/**
 * Set the tags of one person. The caller needs `org_tags:apply` and must be
 * allowed to act on the person: someone above them on the chart, or a role that
 * reaches the whole chart. Nobody tags themself. An archived tag the person
 * already carries may stay or go, and cannot be added.
 */
export async function setOrgPersonTagsAction(input: {
  personId: string;
  tagIds: string[];
}): Promise<OrgTagActionResult> {
  const personId = orgChartId(input?.personId);
  if (!personId) return refuse("personNotFound");
  if (!Array.isArray(input.tagIds)) return refuse("invalidInput");
  const wanted = [...new Set(input.tagIds.map((id) => orgChartId(id)))];
  if (wanted.some((id) => id === null)) return refuse("invalidInput");
  const tagIds = wanted as string[];
  if (tagIds.length > ORG_PERSON_TAG_LIMIT) return refuse("tooManyTags");

  let reach;
  try {
    reach = await requireOrgReach("org_tags:apply");
  } catch {
    return refuse("notPermitted");
  }
  const workspaceId = reach.workspaceId;
  // Out of reach and unknown answer alike, so the action never confirms that a
  // person the caller cannot see exists.
  const below = await peopleBelowViewer(reach, [personId]);
  if (!below.has(personId)) return refuse("personNotFound");

  const result = await db.transaction(async (tx) => {
    // One writer per person at a time, so two saves cannot interleave.
    await tx
      .select({ id: orgPeople.id })
      .from(orgPeople)
      .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.id, personId)))
      .for("update");
    const current = await tx
      .select({ tagId: orgPersonTags.tagId })
      .from(orgPersonTags)
      .where(
        and(eq(orgPersonTags.workspaceId, workspaceId), eq(orgPersonTags.personId, personId)),
      );
    const held = new Set(current.map((row) => row.tagId));
    const added = tagIds.filter((id) => !held.has(id));
    const removed = [...held].filter((id) => !tagIds.includes(id));

    if (added.length > 0) {
      const usable = await tx
        .select({ id: orgTags.id })
        .from(orgTags)
        .where(
          and(
            eq(orgTags.workspaceId, workspaceId),
            eq(orgTags.archived, false),
            inArray(orgTags.id, added),
          ),
        );
      if (usable.length !== added.length) return { ok: false as const };
      await tx
        .insert(orgPersonTags)
        .values(
          added.map((tagId) => ({ workspaceId, personId, tagId, createdById: reach.userId })),
        )
        .onConflictDoNothing();
    }
    if (removed.length > 0) {
      await tx
        .delete(orgPersonTags)
        .where(
          and(
            eq(orgPersonTags.workspaceId, workspaceId),
            eq(orgPersonTags.personId, personId),
            inArray(orgPersonTags.tagId, removed),
          ),
        );
    }
    return { ok: true as const, added, removed };
  });
  if (!result.ok) return refuse("tagNotFound");

  if (result.added.length > 0 || result.removed.length > 0) {
    await logAuditEvent({
      workspaceId,
      actorId: reach.userId,
      action: "org_chart.person_tags_changed",
      resourceType: "org_person",
      resourceId: personId,
      metadata: {
        added: result.added.join(","),
        removed: result.removed.join(","),
      },
    });
  }
  revalidatePath(ORG_CHART_PATH);
  return { ok: true };
}
