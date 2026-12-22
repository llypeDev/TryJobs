import "server-only";

import { and, asc, count, eq, inArray, sql } from "drizzle-orm";

import { db, orgPeople, orgPersonTags, orgTags } from "@tryjobs/db";

import { requirePermission } from "@/features/workspaces/permissions-server";

import { personBelowViewerSql, type OrgReach } from "./reach";
import { isOrgTagTone, type OrgTagCatalogRow, type OrgTagOption } from "./tags-shared";

/**
 * People tags, read side.
 *
 * A tag on a person is seen by the members who may act on that person and hold
 * `org_tags:apply`: the people above them on the chart, and roles that reach
 * the whole chart. The person themself never sees their own tags, and neither
 * does a colleague who merely sits in the same unit (see `reach.ts`). Every
 * read here applies that rule itself.
 */

type TagRow = {
  id: string;
  name: string;
  description: string | null;
  tone: string;
  archived: boolean;
};

const tagColumns = {
  id: orgTags.id,
  name: orgTags.name,
  description: orgTags.description,
  tone: orgTags.tone,
  archived: orgTags.archived,
} as const;

const toOption = (row: TagRow): OrgTagOption => ({
  id: row.id,
  name: row.name,
  description: row.description,
  tone: isOrgTagTone(row.tone) ? row.tone : "neutral",
  archived: row.archived,
});

/** The whole catalog, with how many active people carry each tag. For whoever manages tags. */
export async function listOrgTagCatalog(): Promise<OrgTagCatalogRow[]> {
  const { organization } = await requirePermission("org_tags:manage");
  const workspaceId = organization.id;
  const [tags, counts] = await Promise.all([
    db
      .select(tagColumns)
      .from(orgTags)
      .where(eq(orgTags.workspaceId, workspaceId))
      .orderBy(asc(orgTags.archived), asc(sql`lower(${orgTags.name})`)),
    db
      .select({ tagId: orgPersonTags.tagId, total: count() })
      .from(orgPersonTags)
      .innerJoin(orgPeople, eq(orgPeople.id, orgPersonTags.personId))
      .where(and(eq(orgPersonTags.workspaceId, workspaceId), eq(orgPeople.active, true)))
      .groupBy(orgPersonTags.tagId),
  ]);
  const byTag = new Map(counts.map((row) => [row.tagId, row.total]));
  return tags.map((tag) => ({ ...toOption(tag), peopleCount: byTag.get(tag.id) ?? 0 }));
}

/** The tags that can be given right now. Empty for a member who cannot tag. */
export async function listAssignableOrgTags(reach: OrgReach): Promise<OrgTagOption[]> {
  if (!reach.canTag) return [];
  const rows = await db
    .select(tagColumns)
    .from(orgTags)
    .where(and(eq(orgTags.workspaceId, reach.workspaceId), eq(orgTags.archived, false)))
    .orderBy(asc(sql`lower(${orgTags.name})`));
  return rows.map(toOption);
}

/**
 * The tags of each of `personIds` that the member may see. People the member
 * may not act on are simply absent from the result.
 */
export async function tagsForPeople(
  reach: OrgReach,
  personIds: readonly string[],
): Promise<Map<string, OrgTagOption[]>> {
  const result = new Map<string, OrgTagOption[]>();
  const unique = [...new Set(personIds)];
  if (!reach.canTag || unique.length === 0) return result;
  const rows = await db
    .select({ personId: orgPersonTags.personId, ...tagColumns })
    .from(orgPersonTags)
    .innerJoin(orgTags, eq(orgTags.id, orgPersonTags.tagId))
    .innerJoin(orgPeople, eq(orgPeople.id, orgPersonTags.personId))
    .where(
      and(
        eq(orgPersonTags.workspaceId, reach.workspaceId),
        eq(orgPeople.workspaceId, reach.workspaceId),
        inArray(orgPersonTags.personId, unique),
        personBelowViewerSql(reach),
      ),
    )
    .orderBy(asc(sql`lower(${orgTags.name})`));
  for (const { personId, ...tag } of rows) {
    const list = result.get(personId) ?? [];
    list.push(toOption(tag));
    result.set(personId, list);
  }
  return result;
}

export type OrgTagUsage = OrgTagOption & {
  /** Active people the member may act on who carry the tag. */
  peopleCount: number;
};

/** The tags in use among the people the member may act on, most used first. */
export async function listOrgTagUsage(reach: OrgReach): Promise<OrgTagUsage[]> {
  if (!reach.canTag) return [];
  const rows = await db
    .select({ ...tagColumns, total: count() })
    .from(orgPersonTags)
    .innerJoin(orgTags, eq(orgTags.id, orgPersonTags.tagId))
    .innerJoin(orgPeople, eq(orgPeople.id, orgPersonTags.personId))
    .where(
      and(
        eq(orgPersonTags.workspaceId, reach.workspaceId),
        eq(orgPeople.workspaceId, reach.workspaceId),
        eq(orgPeople.active, true),
        personBelowViewerSql(reach),
      ),
    )
    .groupBy(orgTags.id, orgTags.name, orgTags.description, orgTags.tone, orgTags.archived)
    .orderBy(sql`count(*) desc`, asc(sql`lower(${orgTags.name})`));
  return rows.map(({ total, ...tag }) => ({ ...toOption(tag), peopleCount: total }));
}
