import { z } from "zod";

/**
 * Levels of the org chart: the rungs people are shown on at the top of the
 * chart, first rung first. Each level gathers the job titles the workspace
 * says it does. Client safe: the reads, the actions, the editor's live preview
 * and the tests all place a job title with the code here.
 */

export type OrgLevel = {
  id: string;
  name: string;
  /** Job titles that belong here. `*` stands for anything. */
  titles: string[];
};

/** Levels a workspace can define. */
export const ORG_LEVEL_LIMIT = 20;
/** Job titles one level can list. */
export const ORG_LEVEL_TITLE_LIMIT = 60;
export const ORG_LEVEL_NAME_MAX = 60;
export const ORG_LEVEL_TITLE_MAX = 120;

const LEVEL_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** A level id from a query string, or null. */
export function orgLevelId(value: string | string[] | undefined): string | null {
  return typeof value === "string" && LEVEL_ID.test(value) ? value : null;
}

/**
 * Where a workspace starts: a common ladder, by job titles in Portuguese. It is
 * a suggestion, not a rule. A level nobody matches is not shown, and the first
 * change someone makes stores the workspace's own list in its place. Names come
 * from the message catalogs, under `levels.suggested`.
 */
export const SUGGESTED_ORG_LEVELS = [
  { id: "presidency", titles: ["presidente*", "vice-presidente*", "CEO"] },
  { id: "board", titles: ["diretor*", "superintendente*"] },
  { id: "general-management", titles: ["gerente geral*"] },
  {
    id: "distribution-centers",
    titles: ["gerente de CD*", "gerente CD*", "gerente*centro de distribuição*"],
  },
  { id: "district-management", titles: ["gerente distrital*"] },
  { id: "regional-management", titles: ["gerente regional*"] },
  { id: "management", titles: ["gerente*"] },
  { id: "coordination", titles: ["coordenador*"] },
  { id: "supervision", titles: ["supervisor*"] },
] as const satisfies readonly Omit<OrgLevel, "name">[];

export type SuggestedOrgLevelId = (typeof SUGGESTED_ORG_LEVELS)[number]["id"];

/**
 * What two spellings of one job title have in common: case, accents, hyphens
 * and repeated spaces make no difference.
 */
export function normalizeJobTitle(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[-\u2010-\u2015_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A rule as compared: normalized, and "manager *" the same as "manager*". */
function normalizeRule(rule: string): string {
  return normalizeJobTitle(rule).replace(/\s*\*[\s*]*/g, "*");
}

/**
 * Whether a title is the parts of a rule in order, with anything between them.
 * Walks the title once, so a rule made of many `*` cannot make it slow.
 */
function matchesParts(parts: readonly string[], title: string): boolean {
  const first = parts[0]!;
  const last = parts[parts.length - 1]!;
  if (title.length < first.length + last.length) return false;
  if (!title.startsWith(first) || !title.endsWith(last)) return false;
  const end = title.length - last.length;
  let from = first.length;
  for (const part of parts.slice(1, -1)) {
    const at = title.indexOf(part, from);
    if (at < 0 || at + part.length > end) return false;
    from = at + part.length;
  }
  return true;
}

/**
 * Places job titles on the ladder: the index of the level a title falls in, or
 * null. When several levels claim a title the most specific rule wins: the title
 * written in full, then the rule that spells out more of it. Two rules just as
 * specific go to the level higher up. So "regional manager*" keeps its people
 * wherever it stands next to "manager*".
 */
export function orgLevelMatcher(
  levels: readonly { titles: readonly string[] }[],
): (jobTitle: string | null) => number | null {
  const exact = new Map<string, number>();
  const patterns: { level: number; weight: number; parts: string[] }[] = [];
  levels.forEach((level, index) => {
    for (const title of level.titles) {
      const rule = normalizeRule(title);
      if (!rule) continue;
      const parts = rule.split("*");
      if (parts.length === 1) {
        if (!exact.has(rule)) exact.set(rule, index);
      } else {
        patterns.push({ level: index, weight: rule.length - (parts.length - 1), parts });
      }
    }
  });
  patterns.sort((a, b) => b.weight - a.weight || a.level - b.level);
  return (jobTitle) => {
    const title = jobTitle ? normalizeJobTitle(jobTitle) : "";
    if (!title) return null;
    return (
      exact.get(title) ??
      patterns.find((pattern) => matchesParts(pattern.parts, title))?.level ??
      null
    );
  };
}

/** Sort people by level, then keep the order they came in. Titles in no level go last. */
export function sortByOrgLevel<T extends { jobTitle: string | null }>(
  people: readonly T[],
  levels: readonly { titles: readonly string[] }[],
): T[] {
  const levelOf = orgLevelMatcher(levels);
  return people
    .map((person) => ({ person, level: levelOf(person.jobTitle) ?? levels.length }))
    .sort((a, b) => a.level - b.level)
    .map(({ person }) => person);
}

/** A list of job titles as saved, each one once. Roles list them too, for the people they are suggested to. */
export const jobTitleRulesSchema = z
  .array(z.string().trim().min(1).max(ORG_LEVEL_TITLE_MAX))
  .max(ORG_LEVEL_TITLE_LIMIT)
  .transform((titles) => {
    const seen = new Set<string>();
    return titles.filter((title) => {
      const rule = normalizeRule(title);
      if (!rule || seen.has(rule)) return false;
      seen.add(rule);
      return true;
    });
  });

const titlesSchema = jobTitleRulesSchema.refine((titles) => titles.length > 0);

/** The whole list, as saved. An empty one is allowed: the chart then has no levels. */
export const orgLevelsSchema = z
  .array(
    z.object({
      id: z.string().regex(LEVEL_ID),
      name: z.string().trim().min(1).max(ORG_LEVEL_NAME_MAX),
      titles: titlesSchema,
    }),
  )
  .max(ORG_LEVEL_LIMIT)
  .refine((levels) => new Set(levels.map((level) => level.id)).size === levels.length);

/** Whether two levels carry the same name, spelling aside. */
export function hasRepeatedLevelName(levels: readonly { name: string }[]): boolean {
  return new Set(levels.map((level) => normalizeJobTitle(level.name))).size !== levels.length;
}

/** A job title in use on the chart, with how many active people hold it. */
export type OrgJobTitleUsage = {
  title: string;
  people: number;
  /** How many of them have someone reporting to them. */
  withTeam: number;
};

export const countPeople = (titles: readonly OrgJobTitleUsage[]): number =>
  titles.reduce((total, title) => total + title.people, 0);

/** The job titles in use that each level gathers, in the order of the levels, and the ones no level does. */
export function placeJobTitles(
  levels: readonly { titles: readonly string[] }[],
  titles: readonly OrgJobTitleUsage[],
): { byLevel: OrgJobTitleUsage[][]; outside: OrgJobTitleUsage[] } {
  const levelOf = orgLevelMatcher(levels);
  const byLevel: OrgJobTitleUsage[][] = levels.map(() => []);
  const outside: OrgJobTitleUsage[] = [];
  for (const title of titles) {
    const index = levelOf(title.title);
    (index === null ? outside : byLevel[index]!).push(title);
  }
  return { byLevel, outside };
}

export const ORG_LEVEL_FAILURE_CODES = [
  "notPermitted",
  "invalidInput",
  "nameTaken",
  "tooManyLevels",
  "changedMeanwhile",
] as const;
export type OrgLevelFailureCode = (typeof ORG_LEVEL_FAILURE_CODES)[number];

export type OrgLevelActionResult = { ok: true } | { ok: false; code: OrgLevelFailureCode };
