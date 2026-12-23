import "server-only";

import { and, asc, count, desc, eq, ilike, inArray, isNull, lte, or, sql } from "drizzle-orm";

import {
  db,
  jobs,
  member,
  orgImports,
  orgPeople,
  orgPersonTags,
  orgUnits,
  user,
  type OrgImportSummary,
} from "@tryjobs/db";

import { jobScopeSql } from "@/features/search/scope";
import { resolveSearchActor } from "@/features/search/workspace-search";
import { requirePermission } from "@/features/workspaces/permissions-server";

import { shortBranchName } from "./branch-name";
import { trailsFor } from "./job-unit";
import { orgJobTitlesInReach, readOrgLevels } from "./levels";
import { orgLevelMatcher, sortByOrgLevel, type OrgLevel } from "./levels-shared";
import {
  getViewerPersonId,
  peopleBelowViewer,
  personBelowViewerSql,
  personInReachSql,
  requireOrgReach,
  unitPathInReachSql,
  type OrgReach,
} from "./reach";
import type { OrgUnitKind } from "./snapshot";
import { listAssignableOrgTags, listOrgTagUsage, tagsForPeople, type OrgTagUsage } from "./tags";
import type { OrgTagOption } from "./tags-shared";
import { escapeLike, unitSearchSql } from "./unit-search";

/**
 * Reads for the org chart. Every function requires `org_chart:view` itself, so
 * the page guard is never the only check, and cuts what it returns to the part
 * of the chart the member reaches (see `reach.ts`): a role with access to every
 * job reads the whole chart, a narrower one reads the member's own unit.
 */

export type OrgPersonCard = {
  id: string;
  externalId: string;
  name: string;
  jobTitle: string | null;
  unitId: string | null;
  /**
   * Where they sit, as a card shows it: the branch, without the company's name
   * in front, and then the unit. Store managers all sit in a department of the
   * same name, so the unit alone would not tell them apart.
   */
  place: string[];
  /** Active people who report directly to this person. */
  reportCount: number;
  /** The person's tags, when the viewer may see them: empty otherwise. */
  tags: OrgTagOption[];
};

export type OrgUnitRow = {
  id: string;
  externalId: string;
  name: string;
  kind: OrgUnitKind;
  /** Active people in this unit and every unit below it. */
  headcount: number;
  /** Active units directly below this one. */
  childCount: number;
};

/** Lists longer than this are cut; the page says how many there are in all. */
export const ORG_LIST_LIMIT = 300;
export const ORG_SEARCH_LIMIT = 50;
/** Units listed under a unit. A company can have hundreds of branches: past this, search. */
export const ORG_UNIT_LIST_LIMIT = 100;
/** People shown on each level at the top of the chart. The rest are one click away. */
export const ORG_LEVEL_PREVIEW = 6;
/** A level with no more people than this is shown whole. */
const ORG_LEVEL_WHOLE = 12;
/** People on each page of one level. */
export const ORG_LEVEL_PAGE = 60;
/** How far up a reporting line is followed. A loop cannot get past a load, but a cap costs nothing. */
const MAX_CHAIN = 40;

const personColumns = {
  id: orgPeople.id,
  externalId: orgPeople.externalId,
  name: orgPeople.name,
  jobTitle: orgPeople.jobTitle,
  unitId: orgPeople.unitId,
  unitName: orgUnits.name,
  unitPath: orgUnits.path,
  managerId: orgPeople.managerId,
} as const;

type PersonRow = Omit<OrgPersonCard, "place" | "reportCount" | "tags"> & {
  unitName: string | null;
  unitPath: string | null;
  managerId: string | null;
};

const toCard = (
  row: PersonRow,
  branch: { id: string; name: string } | undefined,
  reportCount: number,
  tags: OrgTagOption[],
): OrgPersonCard => ({
  id: row.id,
  externalId: row.externalId,
  name: row.name,
  jobTitle: row.jobTitle,
  unitId: row.unitId,
  place: [branch?.name, branch?.id === row.unitId ? null : row.unitName].filter(
    (name): name is string => Boolean(name),
  ),
  reportCount,
  tags,
});

/** The branch each unit path runs through, by path: the nearest one, named short. */
async function branchesByPath(
  workspaceId: string,
  paths: readonly (string | null)[],
): Promise<Map<string, { id: string; name: string }>> {
  const idsOf = (path: string) => path.split("/").filter(Boolean);
  const unique = [...new Set(paths.filter((path): path is string => path !== null))];
  if (unique.length === 0) return new Map();
  const rows = await db
    .select({ id: orgUnits.id, name: orgUnits.name, kind: orgUnits.kind })
    .from(orgUnits)
    .where(
      and(
        eq(orgUnits.workspaceId, workspaceId),
        inArray(orgUnits.id, [...new Set(unique.flatMap(idsOf))]),
        inArray(orgUnits.kind, ["company", "branch"] satisfies OrgUnitKind[]),
      ),
    );
  const byId = new Map(rows.map((row) => [row.id, row]));
  const branches = new Map<string, { id: string; name: string }>();
  for (const path of unique) {
    const above = idsOf(path).flatMap((id) => byId.get(id) ?? []);
    const branch = above.findLast((unit) => unit.kind === "branch");
    if (!branch) continue;
    const company = above.findLast((unit) => unit.kind === "company");
    branches.set(path, {
      id: branch.id,
      name: shortBranchName(branch.name, company?.name ?? null),
    });
  }
  return branches;
}

async function withReportCounts(
  reach: OrgReach,
  rows: readonly PersonRow[],
): Promise<OrgPersonCard[]> {
  const workspaceId = reach.workspaceId;
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [counts, tags, branches] = await Promise.all([
    db
      .select({ managerId: orgPeople.managerId, total: count() })
      .from(orgPeople)
      .where(
        and(
          eq(orgPeople.workspaceId, workspaceId),
          eq(orgPeople.active, true),
          inArray(orgPeople.managerId, ids),
          personInReachSql(reach),
        ),
      )
      .groupBy(orgPeople.managerId),
    tagsForPeople(reach, ids),
    branchesByPath(
      workspaceId,
      rows.map((row) => row.unitPath),
    ),
  ]);
  const byManager = new Map(counts.map((row) => [row.managerId, row.total]));
  return rows.map((row) =>
    toCard(
      row,
      row.unitPath ? branches.get(row.unitPath) : undefined,
      byManager.get(row.id) ?? 0,
      tags.get(row.id) ?? [],
    ),
  );
}

export type OrgChartOverview = {
  /** Whether the member reads the whole chart or only their own part of it. */
  reach: OrgReach["kind"];
  /** The person the member is on the chart. A member limited to their own part needs one to see anything. */
  viewerPersonId: string | null;
  people: number;
  units: number;
  lastImport: {
    createdAt: Date;
    source: string | null;
    actorName: string | null;
    summary: OrgImportSummary;
  } | null;
};

export async function getOrgChartOverview(): Promise<OrgChartOverview> {
  const reach = await requireOrgReach();
  const workspaceId = reach.workspaceId;
  const [[people], [units], [lastImport], viewerPersonId] = await Promise.all([
    db
      .select({ total: count() })
      .from(orgPeople)
      .where(
        and(
          eq(orgPeople.workspaceId, workspaceId),
          eq(orgPeople.active, true),
          personInReachSql(reach),
        ),
      ),
    db
      .select({ total: count() })
      .from(orgUnits)
      .where(
        and(
          eq(orgUnits.workspaceId, workspaceId),
          eq(orgUnits.active, true),
          unitPathInReachSql(reach),
        ),
      ),
    db
      .select({
        createdAt: orgImports.createdAt,
        source: orgImports.source,
        actorName: user.name,
        summary: orgImports.summary,
      })
      .from(orgImports)
      .leftJoin(user, eq(user.id, orgImports.actorId))
      .where(eq(orgImports.workspaceId, workspaceId))
      .orderBy(desc(orgImports.createdAt))
      .limit(1),
    getViewerPersonId(reach),
  ]);
  return {
    reach: reach.kind,
    viewerPersonId,
    people: people?.total ?? 0,
    units: units?.total ?? 0,
    lastImport: lastImport ?? null,
  };
}

export type OrgLevelSection = {
  id: string;
  name: string;
  /** Everyone on this level, shown here or not. */
  total: number;
  /** The first of them by name, or all of them when they are few. */
  people: OrgPersonCard[];
};

export type OrgPeopleRoots = {
  /**
   * The levels the workspace defined that have someone on them, top first.
   * Empty when no job title the member reaches falls in a level.
   */
  levels: OrgLevelSection[];
  /** People whose job title is on no level. 0 when there are no levels to show. */
  outsideLevels: number;
  /**
   * People with no manager who have at least one report: the tops of the chart.
   * For a member limited to their own part, "no manager" means none inside it.
   * Whoever is already on the first level shown is left out.
   */
  leaders: OrgPersonCard[];
  /** People with no manager and no reports: on the chart, attached to nobody. */
  unattached: OrgPersonCard[];
  unattachedTotal: number;
};

/** A level with someone on it, and which of the job titles in use it gathers. */
type FilledLevel = { level: OrgLevel; titles: string[]; total: number };

/** The workspace's levels as they fall on the job titles the member reaches. */
async function fillLevels(
  reach: OrgReach,
): Promise<{ levels: OrgLevel[]; filled: FilledLevel[]; outside: number }> {
  const [{ levels }, titles] = await Promise.all([
    readOrgLevels(reach.workspaceId),
    orgJobTitlesInReach(reach),
  ]);
  const levelOf = orgLevelMatcher(levels);
  const all = levels.map((level): FilledLevel => ({ level, titles: [], total: 0 }));
  let outside = 0;
  for (const row of titles) {
    const index = levelOf(row.title);
    if (index === null || row.title === null) {
      outside += row.people;
      continue;
    }
    all[index]!.titles.push(row.title);
    all[index]!.total += row.people;
  }
  return { levels, filled: all.filter((level) => level.total > 0), outside };
}

/** The first people of each level, by name, read in one query. */
async function levelSections(
  reach: OrgReach,
  filled: readonly FilledLevel[],
): Promise<OrgLevelSection[]> {
  if (filled.length === 0) return [];
  const placement = filled.flatMap(({ titles }, level) =>
    titles.map((title) => ({ title, level })),
  );
  const ranked = db
    .select({
      id: orgPeople.id,
      level: sql<number>`placed.level`.as("level"),
      position:
        sql<number>`(row_number() over (partition by placed.level order by ${orgPeople.name}, ${orgPeople.id}))::int`.as(
          "position",
        ),
    })
    .from(orgPeople)
    .innerJoin(
      sql`jsonb_to_recordset(${JSON.stringify(placement)}::jsonb) as placed(title text, level int)`,
      sql`placed.title = ${orgPeople.jobTitle}`,
    )
    .where(
      and(
        eq(orgPeople.workspaceId, reach.workspaceId),
        eq(orgPeople.active, true),
        personInReachSql(reach),
      ),
    )
    .as("ranked");
  const rows = await db
    .select({ ...personColumns, level: ranked.level, position: ranked.position })
    .from(ranked)
    .innerJoin(orgPeople, eq(orgPeople.id, ranked.id))
    .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
    .where(lte(ranked.position, ORG_LEVEL_WHOLE))
    .orderBy(ranked.level, ranked.position);
  const shown = rows.filter(
    (row) =>
      filled[row.level]!.total <= ORG_LEVEL_WHOLE || row.position <= ORG_LEVEL_PREVIEW,
  );
  const cards = await withReportCounts(reach, shown);
  return filled.map(({ level, total }, index) => ({
    id: level.id,
    name: level.name,
    total,
    people: cards.filter((_, position) => shown[position]!.level === index),
  }));
}

export type OrgPeopleByLevel = {
  level: { id: string; name: string };
  people: OrgPersonCard[];
  total: number;
  /** From 1. A page past the end gives the last one. */
  page: number;
  pages: number;
};

/** The people on one level, by name, a page at a time. Null when there is no such level. */
export async function listOrgPeopleByLevel(
  levelId: string,
  page = 1,
): Promise<OrgPeopleByLevel | null> {
  const reach = await requireOrgReach();
  const { levels, filled } = await fillLevels(reach);
  const level = levels.find((item) => item.id === levelId);
  if (!level) return null;
  const found = filled.find((item) => item.level.id === levelId);
  const total = found?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / ORG_LEVEL_PAGE));
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  const rows = found
    ? await db
        .select(personColumns)
        .from(orgPeople)
        .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
        .where(
          and(
            eq(orgPeople.workspaceId, reach.workspaceId),
            eq(orgPeople.active, true),
            inArray(orgPeople.jobTitle, found.titles),
            personInReachSql(reach),
          ),
        )
        .orderBy(asc(orgPeople.name), asc(orgPeople.id))
        .limit(ORG_LEVEL_PAGE)
        .offset((current - 1) * ORG_LEVEL_PAGE)
    : [];
  return {
    level: { id: level.id, name: level.name },
    people: await withReportCounts(reach, rows),
    total,
    page: current,
    pages,
  };
}

export async function getOrgPeopleRoots(): Promise<OrgPeopleRoots> {
  const reach = await requireOrgReach();
  const workspaceId = reach.workspaceId;
  const reportInReach = personInReachSql(reach, {
    id: sql`report.id`,
    unitId: sql`report.unit_id`,
  });
  const hasReports = sql`exists (select 1 from ${orgPeople} as report where report.manager_id = ${orgPeople.id} and report.active${reportInReach ? sql` and ${reportInReach}` : sql``})`;
  const managerInReach = personInReachSql(reach, {
    id: sql`boss.id`,
    unitId: sql`boss.unit_id`,
  });
  const rootWhere = and(
    eq(orgPeople.workspaceId, workspaceId),
    eq(orgPeople.active, true),
    personInReachSql(reach),
    managerInReach
      ? sql`(${orgPeople.managerId} is null or not exists (select 1 from ${orgPeople} as boss where boss.id = ${orgPeople.managerId} and boss.active and ${managerInReach}))`
      : isNull(orgPeople.managerId),
  );
  const [{ levels, filled, outside }, leaders, unattached, [unattachedTotal]] = await Promise.all([
    fillLevels(reach),
    db
      .select(personColumns)
      .from(orgPeople)
      .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
      .where(and(rootWhere, hasReports))
      .orderBy(asc(orgPeople.name))
      .limit(ORG_LIST_LIMIT),
    db
      .select(personColumns)
      .from(orgPeople)
      .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
      .where(and(rootWhere, sql`not ${hasReports}`))
      .orderBy(asc(orgPeople.name))
      .limit(ORG_SEARCH_LIMIT),
    db
      .select({ total: count() })
      .from(orgPeople)
      .where(and(rootWhere, sql`not ${hasReports}`)),
  ]);
  const levelOf = orgLevelMatcher(levels);
  const firstShown = filled[0] ? levels.indexOf(filled[0].level) : null;
  const [sections, leaderCards, unattachedCards] = await Promise.all([
    levelSections(reach, filled),
    withReportCounts(
      reach,
      sortByOrgLevel(leaders, levels).filter(
        (person) => firstShown === null || levelOf(person.jobTitle) !== firstShown,
      ),
    ),
    withReportCounts(reach, unattached),
  ]);
  return {
    levels: sections,
    outsideLevels: filled.length > 0 ? outside : 0,
    leaders: leaderCards,
    unattached: unattachedCards,
    unattachedTotal: unattachedTotal?.total ?? 0,
  };
}

export type OrgLinkedMember = { id: string; name: string; email: string };

export type OrgPersonFocus = {
  person: OrgPersonCard;
  /** The workspace member this person signs in as, if any. */
  member: OrgLinkedMember | null;
  /** Reporting line above the person, top of the company first. */
  chain: OrgPersonCard[];
  /** The people who report to them, by level and then by name. */
  reports: OrgPersonCard[];
  reportsTotal: number;
  /**
   * The viewer may act on this person: they report to the viewer, or the viewer
   * reaches the whole chart and is not this person.
   */
  canAct: boolean;
  /** The viewer may see and set this person's tags. */
  canTag: boolean;
  /** The tags the viewer can give this person. Empty unless they may tag them. */
  assignableTags: OrgTagOption[];
  /** The viewer may open this person's replacement. */
  canReplace: boolean;
  /** Replacements of this person still under way, among the jobs the viewer can open. */
  replacements: OrgPersonReplacement[];
};

export type OrgPersonReplacement = {
  jobId: string;
  title: string;
  status: "draft" | "open" | "closed";
  confidential: boolean;
};

/**
 * Jobs opened to replace a person that are not closed yet. Job access decides
 * what comes back, not the org chart: a confidential replacement is listed only
 * for its hiring team and for roles that reach every job.
 */
async function openReplacementsOf(personId: string): Promise<OrgPersonReplacement[]> {
  const actor = await resolveSearchActor();
  if (!actor.permissions.includes("jobs:view")) return [];
  return db
    .select({
      jobId: jobs.id,
      title: jobs.title,
      status: jobs.status,
      confidential: jobs.confidential,
    })
    .from(jobs)
    .where(
      and(
        eq(jobs.workspaceId, actor.workspaceId),
        eq(jobs.replacesPersonId, personId),
        isNull(jobs.deletedAt),
        sql`${jobs.status} <> 'closed'`,
        jobScopeSql(actor),
      ),
    )
    .orderBy(desc(jobs.createdAt))
    .limit(10);
}

export async function getOrgPersonFocus(personId: string): Promise<OrgPersonFocus | null> {
  const reach = await requireOrgReach();
  const workspaceId = reach.workspaceId;

  const loadPerson = async (id: string): Promise<PersonRow | null> => {
    const [row] = await db
      .select(personColumns)
      .from(orgPeople)
      .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
      .where(
        and(
          eq(orgPeople.workspaceId, workspaceId),
          eq(orgPeople.id, id),
          personInReachSql(reach),
        ),
      )
      .limit(1);
    return row ?? null;
  };

  const person = await loadPerson(personId);
  if (!person) return null;

  const above: PersonRow[] = [];
  const seen = new Set([person.id]);
  let managerId = person.managerId;
  while (managerId && !seen.has(managerId) && above.length < MAX_CHAIN) {
    const manager = await loadPerson(managerId);
    if (!manager) break;
    seen.add(manager.id);
    above.unshift(manager);
    managerId = manager.managerId;
  }

  const reportsWhere = and(
    eq(orgPeople.workspaceId, workspaceId),
    eq(orgPeople.active, true),
    eq(orgPeople.managerId, person.id),
    personInReachSql(reach),
  );
  // Which account a person signs in with is for whoever reads the whole chart.
  const loadLinkedMember =
    reach.kind === "all"
      ? db
          .select({ id: member.id, name: user.name, email: user.email })
          .from(orgPeople)
          .innerJoin(member, eq(member.id, orgPeople.memberId))
          .innerJoin(user, eq(user.id, member.userId))
          .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.id, person.id)))
          .limit(1)
      : Promise.resolve([] as OrgLinkedMember[]);
  const [reports, [reportsTotal], [linkedMember], below, { levels }] = await Promise.all([
    db
      .select(personColumns)
      .from(orgPeople)
      .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
      .where(reportsWhere)
      .orderBy(asc(orgPeople.name))
      .limit(ORG_LIST_LIMIT),
    db.select({ total: count() }).from(orgPeople).where(reportsWhere),
    loadLinkedMember,
    peopleBelowViewer(reach, [person.id]),
    readOrgLevels(workspaceId),
  ]);
  const canAct = below.has(person.id);

  const [focusCard, chain, reportCards, assignableTags, replacements] = await Promise.all([
    withReportCounts(reach, [person]),
    withReportCounts(reach, above),
    withReportCounts(reach, sortByOrgLevel(reports, levels)),
    canAct ? listAssignableOrgTags(reach) : [],
    openReplacementsOf(person.id),
  ]);
  return {
    person: focusCard[0]!,
    member: linkedMember ?? null,
    chain,
    reports: reportCards,
    reportsTotal: reportsTotal?.total ?? 0,
    canAct,
    canTag: canAct && reach.canTag,
    assignableTags,
    canReplace: canAct && reach.canCreateJobs,
    replacements,
  };
}

/** The tags in use among the people the viewer may act on, to filter the chart by. */
export async function getOrgTagFilters(): Promise<OrgTagUsage[]> {
  return listOrgTagUsage(await requireOrgReach());
}

export type OrgPeopleByTag = {
  tag: OrgTagOption;
  people: OrgPersonCard[];
  total: number;
};

/** The people the viewer may act on who carry one tag. Null when the viewer cannot see it. */
export async function listOrgPeopleByTag(tagId: string): Promise<OrgPeopleByTag | null> {
  const reach = await requireOrgReach();
  if (!reach.canTag) return null;
  const workspaceId = reach.workspaceId;
  const [tag] = (await listOrgTagUsage(reach)).filter((row) => row.id === tagId);
  if (!tag) return null;
  const carries = sql`exists (select 1 from ${orgPersonTags} where ${orgPersonTags.personId} = ${orgPeople.id} and ${orgPersonTags.tagId} = ${tagId} and ${orgPersonTags.workspaceId} = ${workspaceId})`;
  const where = and(
    eq(orgPeople.workspaceId, workspaceId),
    eq(orgPeople.active, true),
    carries,
    personBelowViewerSql(reach),
  );
  const rows = await db
    .select(personColumns)
    .from(orgPeople)
    .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
    .where(where)
    .orderBy(asc(orgPeople.name))
    .limit(ORG_LIST_LIMIT);
  return {
    tag: { id: tag.id, name: tag.name, description: tag.description, tone: tag.tone, archived: tag.archived },
    people: await withReportCounts(reach, rows),
    total: tag.peopleCount,
  };
}

export type OrgLinkableMember = OrgLinkedMember & {
  /** Already linked to someone on the chart: picking them moves nothing, it is refused. */
  linked: boolean;
};

/** Workspace members a person can be linked to. For people who can edit members. */
export async function listOrgLinkableMembers(): Promise<OrgLinkableMember[]> {
  const { organization } = await requirePermission("members:edit");
  const rows = await db
    .select({
      id: member.id,
      name: user.name,
      email: user.email,
      personId: orgPeople.id,
    })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .leftJoin(
      orgPeople,
      and(eq(orgPeople.memberId, member.id), eq(orgPeople.workspaceId, organization.id)),
    )
    .where(and(eq(member.organizationId, organization.id), eq(member.status, "active")))
    .orderBy(asc(user.name));
  return rows.map(({ personId, ...row }) => ({ ...row, linked: personId !== null }));
}

function likePattern(query: string): string {
  return `%${escapeLike(query)}%`;
}

/** Find active people by name, employee number or job title. */
export async function searchOrgPeople(query: string): Promise<OrgPersonCard[]> {
  const reach = await requireOrgReach();
  const workspaceId = reach.workspaceId;
  const term = query.trim().slice(0, 100);
  if (term.length < 2) return [];
  const pattern = likePattern(term);
  const rows = await db
    .select(personColumns)
    .from(orgPeople)
    .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
    .where(
      and(
        eq(orgPeople.workspaceId, workspaceId),
        eq(orgPeople.active, true),
        or(
          ilike(orgPeople.name, pattern),
          ilike(orgPeople.externalId, pattern),
          ilike(orgPeople.jobTitle, pattern),
        ),
        personInReachSql(reach),
      ),
    )
    .orderBy(asc(orgPeople.name))
    .limit(ORG_SEARCH_LIMIT);
  return withReportCounts(reach, rows);
}

/** Active headcount of every unit's subtree, from one pass over the people. */
async function subtreeHeadcounts(workspaceId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ path: orgUnits.path, total: count() })
    .from(orgPeople)
    .innerJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
    .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.active, true)))
    .groupBy(orgUnits.id, orgUnits.path);
  const totals = new Map<string, number>();
  for (const row of rows) {
    for (const unitId of row.path.split("/")) {
      if (unitId) totals.set(unitId, (totals.get(unitId) ?? 0) + row.total);
    }
  }
  return totals;
}

export type OrgUnitSearchRow = OrgUnitRow & {
  /** Names of the units above, top first: tells two "Sales" apart. */
  trail: string[];
};

/** Find active units by name or code, anywhere on the chart. */
export async function searchOrgUnits(query: string): Promise<OrgUnitSearchRow[]> {
  const reach = await requireOrgReach();
  const workspaceId = reach.workspaceId;
  const term = query.trim().slice(0, 100);
  if (term.length < 2) return [];
  const match = unitSearchSql(term);
  const rows = await db
    .select({
      id: orgUnits.id,
      externalId: orgUnits.externalId,
      name: orgUnits.name,
      kind: orgUnits.kind,
      path: orgUnits.path,
    })
    .from(orgUnits)
    .where(
      and(
        eq(orgUnits.workspaceId, workspaceId),
        eq(orgUnits.active, true),
        match.where,
        unitPathInReachSql(reach),
      ),
    )
    .orderBy(...match.orderBy)
    .limit(ORG_SEARCH_LIMIT);
  if (rows.length === 0) return [];

  const [trails, headcounts, childCounts] = await Promise.all([
    trailsFor(workspaceId, rows),
    subtreeHeadcounts(workspaceId),
    db
      .select({ parentId: orgUnits.parentId, total: count() })
      .from(orgUnits)
      .where(
        and(
          eq(orgUnits.workspaceId, workspaceId),
          eq(orgUnits.active, true),
          inArray(
            orgUnits.parentId,
            rows.map((row) => row.id),
          ),
        ),
      )
      .groupBy(orgUnits.parentId),
  ]);
  const childCountByParent = new Map(childCounts.map((row) => [row.parentId, row.total]));
  return rows.map((row) => ({
    id: row.id,
    externalId: row.externalId,
    name: row.name,
    kind: row.kind as OrgUnitKind,
    headcount: headcounts.get(row.id) ?? 0,
    childCount: childCountByParent.get(row.id) ?? 0,
    trail: trails.get(row.id) ?? [],
  }));
}

export type OrgUnitFocus = {
  /**
   * Null at the top level, where `children` are the companies, or the topmost
   * units the member reaches when they are limited to their own part.
   */
  unit: (OrgUnitRow & { active: boolean }) | null;
  /** Units above, top first. */
  trail: { id: string; name: string }[];
  children: OrgUnitRow[];
  childrenTotal: number;
  /** People placed directly in this unit, by level and then by name. */
  people: OrgPersonCard[];
  peopleTotal: number;
};

export async function getOrgUnitFocus(unitId: string | null): Promise<OrgUnitFocus | null> {
  const reach = await requireOrgReach();
  const workspaceId = reach.workspaceId;
  const inReach = unitPathInReachSql(reach);

  const unitColumns = {
    id: orgUnits.id,
    externalId: orgUnits.externalId,
    name: orgUnits.name,
    kind: orgUnits.kind,
    path: orgUnits.path,
    active: orgUnits.active,
  } as const;

  type UnitRecord = {
    id: string;
    externalId: string;
    name: string;
    kind: string;
    path: string;
    active: boolean;
  };
  let unit: UnitRecord | null = null;
  if (unitId) {
    const [row] = await db
      .select(unitColumns)
      .from(orgUnits)
      .where(and(eq(orgUnits.workspaceId, workspaceId), eq(orgUnits.id, unitId), inReach))
      .limit(1);
    if (!row) return null;
    unit = row;
  }

  const parentInReach = unitPathInReachSql(reach, sql`parent.path`);
  const topLevel = parentInReach
    ? sql`(${orgUnits.parentId} is null or not exists (select 1 from ${orgUnits} as parent where parent.id = ${orgUnits.parentId} and ${parentInReach}))`
    : isNull(orgUnits.parentId);
  const childrenWhere = and(
    eq(orgUnits.workspaceId, workspaceId),
    eq(orgUnits.active, true),
    inReach,
    unit ? eq(orgUnits.parentId, unit.id) : topLevel,
  );
  const childCounts = db
    .select({ parentId: orgUnits.parentId, total: count() })
    .from(orgUnits)
    .where(and(eq(orgUnits.workspaceId, workspaceId), eq(orgUnits.active, true)))
    .groupBy(orgUnits.parentId);

  const [children, [childrenTotal], headcounts, childCountRows] = await Promise.all([
    db
      .select(unitColumns)
      .from(orgUnits)
      .where(childrenWhere)
      .orderBy(asc(orgUnits.name))
      .limit(ORG_UNIT_LIST_LIMIT),
    db.select({ total: count() }).from(orgUnits).where(childrenWhere),
    subtreeHeadcounts(workspaceId),
    childCounts,
  ]);
  const childCountByParent = new Map(
    childCountRows.map((row) => [row.parentId, row.total]),
  );
  const toRow = (row: UnitRecord): OrgUnitRow => ({
    id: row.id,
    externalId: row.externalId,
    name: row.name,
    kind: row.kind as OrgUnitKind,
    headcount: headcounts.get(row.id) ?? 0,
    childCount: childCountByParent.get(row.id) ?? 0,
  });

  let trail: { id: string; name: string }[] = [];
  let people: OrgPersonCard[] = [];
  let peopleTotal = 0;
  if (unit) {
    const ancestorIds = unit.path.split("/").filter((id) => id && id !== unit.id);
    if (ancestorIds.length > 0) {
      const ancestors = await db
        .select({ id: orgUnits.id, name: orgUnits.name })
        .from(orgUnits)
        .where(
          and(
            eq(orgUnits.workspaceId, workspaceId),
            inArray(orgUnits.id, ancestorIds),
            inReach,
          ),
        );
      const nameById = new Map(ancestors.map((row) => [row.id, row.name]));
      trail = ancestorIds
        .filter((id) => nameById.has(id))
        .map((id) => ({ id, name: nameById.get(id)! }));
    }
    const peopleWhere = and(
      eq(orgPeople.workspaceId, workspaceId),
      eq(orgPeople.active, true),
      eq(orgPeople.unitId, unit.id),
      personInReachSql(reach),
    );
    const [rows, [total], { levels }] = await Promise.all([
      db
        .select(personColumns)
        .from(orgPeople)
        .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
        .where(peopleWhere)
        .orderBy(asc(orgPeople.name))
        .limit(ORG_LIST_LIMIT),
      db.select({ total: count() }).from(orgPeople).where(peopleWhere),
      readOrgLevels(workspaceId),
    ]);
    people = await withReportCounts(reach, sortByOrgLevel(rows, levels));
    peopleTotal = total?.total ?? 0;
  }

  return {
    unit: unit ? { ...toRow(unit), active: unit.active } : null,
    trail,
    children: children.map(toRow),
    childrenTotal: childrenTotal?.total ?? 0,
    people,
    peopleTotal,
  };
}
