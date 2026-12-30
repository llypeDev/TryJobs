import "server-only";

import { createHash } from "node:crypto";

import { and, asc, count, desc, eq, isNotNull } from "drizzle-orm";

import { db, orgPeople, workspaceSettings } from "@tryjobs/db";

import { getTranslations } from "@/i18n/server";

import {
  SUGGESTED_ORG_LEVELS,
  orgLevelsSchema,
  type OrgJobTitleUsage,
  type OrgLevel,
} from "./levels-shared";
import { personInReachSql, requireOrgReach, wholeChartReach, type OrgReach } from "./reach";

/**
 * Levels of the org chart, read side. The levels themselves are workspace
 * settings and say nothing about anyone; who is on each one always comes from
 * the part of the chart the member reaches.
 */

export type OrgLevels = {
  levels: OrgLevel[];
  /** False while the workspace has not set its own and reads the suggested ones. */
  customized: boolean;
};

async function storedLevels(workspaceId: string): Promise<unknown> {
  const [row] = await db
    .select({ levels: workspaceSettings.orgChartLevels })
    .from(workspaceSettings)
    .where(eq(workspaceSettings.organizationId, workspaceId))
    .limit(1);
  return row?.levels ?? null;
}

async function suggestedLevels(): Promise<OrgLevel[]> {
  const t = await getTranslations("pages.dashboardOrgChart.levels.suggested");
  return SUGGESTED_ORG_LEVELS.map((level) => ({
    id: level.id,
    name: t(level.id),
    titles: [...level.titles],
  }));
}

async function toLevels(stored: unknown): Promise<OrgLevels> {
  const own = orgLevelsSchema.safeParse(stored);
  return own.success
    ? { levels: own.data, customized: true }
    : { levels: await suggestedLevels(), customized: false };
}

/** The workspace's levels, top first: its own, or the suggested ones until it sets them. */
export async function readOrgLevels(workspaceId: string): Promise<OrgLevels> {
  return toLevels(await storedLevels(workspaceId));
}

/** Names one stored list, so a save can tell that the list it started from is still the current one. */
export function orgLevelsVersion(stored: unknown): string {
  if (stored == null) return "suggested";
  return createHash("sha256").update(JSON.stringify(stored)).digest("hex").slice(0, 16);
}

/**
 * The job titles held by the active people the member reaches, most common
 * first. People with no job title come as one row whose title is null.
 */
export async function orgJobTitlesInReach(
  reach: OrgReach,
): Promise<(Omit<OrgJobTitleUsage, "title"> & { title: string | null })[]> {
  const inWorkspace = and(
    eq(orgPeople.workspaceId, reach.workspaceId),
    eq(orgPeople.active, true),
  );
  const managers = db
    .selectDistinct({ id: orgPeople.managerId })
    .from(orgPeople)
    .where(and(inWorkspace, isNotNull(orgPeople.managerId)))
    .as("managers");
  return db
    .select({
      title: orgPeople.jobTitle,
      people: count(),
      withTeam: count(managers.id),
    })
    .from(orgPeople)
    .leftJoin(managers, eq(managers.id, orgPeople.id))
    .where(and(inWorkspace, personInReachSql(reach)))
    .groupBy(orgPeople.jobTitle)
    .orderBy(desc(count()), asc(orgPeople.jobTitle));
}

const named = (
  titles: Awaited<ReturnType<typeof orgJobTitlesInReach>>,
): OrgJobTitleUsage[] =>
  titles.filter((row): row is OrgJobTitleUsage => Boolean(row.title?.trim()));

/**
 * The job titles in use, for whoever says which ones each role is suggested
 * for. Null when there is no chart, or the viewer does not read all of it.
 */
export async function listJobTitlesForRoles(): Promise<OrgJobTitleUsage[] | null> {
  const reach = await wholeChartReach("roles:manage");
  const titles = reach ? named(await orgJobTitlesInReach(reach)) : [];
  return titles.length > 0 ? titles : null;
}

export type OrgLevelEditorData = OrgLevels & {
  /** What the editor goes back to when someone asks for the suggestion again. */
  suggested: OrgLevel[];
  /** The stored list the editor starts from. Sent back with a save. */
  version: string;
  /** Job titles in use, for the live preview and for picking one. */
  titles: OrgJobTitleUsage[];
};

/** What the levels editor works with. For whoever manages the chart's tags and levels. */
export async function getOrgLevelEditor(): Promise<OrgLevelEditorData> {
  const reach = await requireOrgReach("org_tags:manage");
  const stored = await storedLevels(reach.workspaceId);
  const [current, suggested, titles] = await Promise.all([
    toLevels(stored),
    suggestedLevels(),
    orgJobTitlesInReach(reach),
  ]);
  return {
    ...current,
    suggested,
    version: orgLevelsVersion(stored),
    titles: named(titles),
  };
}
