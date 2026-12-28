/**
 * From Pandapé's list of vacancy models and processes to the roles behind
 * them. Client-safe and pure.
 *
 * Companies keep one model per role and per case: "CASHIER - ACME 16",
 * "PCD - CASHIER - ACME 16", "CONFIDENTIAL - CASHIER - ACME 16". The cases
 * describe the same role, so they become one TryJobs template.
 */
import { foldTitle, jobTitleKey, jobTitleWords } from "@/features/job-templates/title";

import { readableTitle } from "./text";

export type PandapeRoleSource = "model" | "process";

/** One Pandapé model or process, as its list returns it. */
export type PandapeListedRole = {
  id: number;
  name: string;
  source: PandapeRoleSource;
  /** When a process was published or created; models carry no date. */
  usedAt?: string | null;
};

export type PandapeRole = {
  key: string;
  source: PandapeRoleSource;
  /** Readable name, without the case markers and the code. */
  label: string;
  code: string | null;
  /** Every Pandapé id of the role, the one that describes it best first. */
  ids: number[];
  lastUsedAt: string | null;
  /** For a process: a model describes the same role. */
  hasModel: boolean;
};

const LEADING_CASE =
  /^\s*(?:[[(]\s*(pcd|confidencial|a?c?tuali[zs]ad[oa]|intern[oa])\s*[\])]|(pcd|confidencial)\b)\s*[-–—:]?\s*/i;
const TRAILING_CASE = /\s*[-–—(]\s*(?:exclusiv[oa]\s+)?(?:para\s+)?pcds?\s*\)?\s*$/i;
const DASHED_CODE = /^(.*\S)\s*[-–—]\s*(\p{L}{2,})\s+(\d{1,8})\s*$/u;
const LOOSE_CODE = /^(.*\S)\s+(\p{L}{2,})\s+(\d{1,8})\s*$/u;
/** Words a number follows for another reason than being a role code. */
const NOT_A_CODE = new Set("ano classe edicao etapa fase grau lote nivel nivell parte tipo turma turno level year".split(" "));
/** How many names must share a label ("ACME 16", "ACME 29") for it to count as a role code. */
const MIN_CODE_USES = 3;

type ParsedName = { base: string; code: string | null; cases: number; updated: boolean };

/** The words this company writes before its role codes. */
function codeLabels(names: readonly string[]): Set<string> {
  const uses = new Map<string, number>();
  for (const name of names) {
    const label = foldTitle(DASHED_CODE.exec(name)?.[2]);
    if (label && !NOT_A_CODE.has(label)) uses.set(label, (uses.get(label) ?? 0) + 1);
  }
  return new Set([...uses].filter(([, count]) => count >= MIN_CODE_USES).map(([label]) => label));
}

function parseName(name: string, labels: ReadonlySet<string>): ParsedName {
  let base = name;
  let cases = 0;
  let updated = false;
  for (let match = LEADING_CASE.exec(base); match && match[0].length < base.length; match = LEADING_CASE.exec(base)) {
    if (/tuali/i.test(match[0])) updated = true;
    else cases += 1;
    base = base.slice(match[0].length);
  }
  const trailing = base.replace(TRAILING_CASE, "");
  if (trailing.trim() && trailing !== base) {
    base = trailing;
    cases += 1;
  }
  const code = DASHED_CODE.exec(base) ?? LOOSE_CODE.exec(base);
  return code && labels.has(foldTitle(code[2]))
    ? { base: code[1]!, code: code[3]!, cases, updated }
    : { base, code: null, cases, updated };
}

type Member = ParsedName & { role: PandapeListedRole };

/** The plain, most recently updated entry describes the role best. */
function byRelevance(a: Member, b: Member): number {
  return (
    a.cases - b.cases ||
    Number(b.updated) - Number(a.updated) ||
    (b.role.usedAt ?? "").localeCompare(a.role.usedAt ?? "") ||
    b.role.id - a.role.id
  );
}

function shareAWord(a: string, b: string): boolean {
  const words = new Set(jobTitleWords(a));
  return jobTitleWords(b).some((word) => words.has(word));
}

function groupMembers(members: readonly Member[]): Member[][] {
  const groups = new Map<string, Member[]>();
  const add = (key: string, member: Member) => {
    const group = groups.get(key);
    if (group) group.push(member);
    else groups.set(key, [member]);
  };
  for (const member of members) {
    const words = jobTitleKey(member.base) || `#${member.role.id}`;
    if (!member.code) {
      add(words, member);
      continue;
    }
    // One code used for unrelated roles is not a role code after all.
    const known = groups.get(`#code ${member.code}`)?.[0];
    add(known && !shareAWord(known.base, member.base) ? `#code ${member.code} ${words}` : `#code ${member.code}`, member);
  }
  // A role written once without its code still is that role, when only one code has its name.
  const codedByTitle = new Map<string, Set<Member[]>>();
  for (const [key, group] of groups) {
    if (!key.startsWith("#code ")) continue;
    for (const member of group) {
      const title = jobTitleKey(member.base);
      codedByTitle.set(title, (codedByTitle.get(title) ?? new Set()).add(group));
    }
  }
  for (const [key, group] of [...groups]) {
    const [coded, another] = codedByTitle.get(key) ?? [];
    if (!coded || another) continue;
    coded.push(...group);
    groups.delete(key);
  }
  return [...groups.values()];
}

/** The roles in Pandapé's lists: models first, then processes, by name. */
export function pandapeRoles(listed: readonly PandapeListedRole[]): PandapeRole[] {
  const labels = codeLabels(listed.map((entry) => entry.name));
  const build = (source: PandapeRoleSource): PandapeRole[] =>
    groupMembers(
      listed.filter((entry) => entry.source === source).map((role) => ({ ...parseName(role.name, labels), role })),
    ).map((group) => {
      const members = [...group].sort(byRelevance);
      const best = members[0]!;
      return {
        key: `${source}:${best.role.id}`,
        source,
        label: readableTitle(best.base) || best.role.name.trim() || `Pandapé #${best.role.id}`,
        code: members.find((member) => member.code)?.code ?? null,
        ids: members.map((member) => member.role.id),
        lastUsedAt: members.reduce<string | null>(
          (latest, { role }) => (role.usedAt && role.usedAt > (latest ?? "") ? role.usedAt : latest),
          null,
        ),
        hasModel: false,
      };
    });
  const models = build("model");
  const known = new Set(models.map((role) => jobTitleKey(role.label)));
  const processes = build("process").map((role) => ({ ...role, hasModel: known.has(jobTitleKey(role.label)) }));
  const byLabel = (a: PandapeRole, b: PandapeRole) => a.label.localeCompare(b.label, "pt-BR");
  return [...models.sort(byLabel), ...processes.sort(byLabel)];
}

/**
 * What a model's name says beyond the job title: "CASHIER - NEW STORE" with
 * the title "Cashier" leaves "New Store". Keeps two models of one role apart.
 */
export function nameQualifiers(label: string, title: string): string {
  const known = jobTitleWords(title);
  const isKnown = (word: string) => {
    const [key] = jobTitleWords(word);
    // Six equal letters forgive a typo, a gender or a plural.
    return !key || known.some((other) => other === key || (key.length > 5 && other.slice(0, 6) === key.slice(0, 6)));
  };
  return label
    .split(/\s[-–—/]\s?|[-–—/]\s|[()]/)
    .flatMap((part) => {
      const words = part.split(/\s+/).filter(Boolean);
      const start = words.findIndex((word) => !isKnown(word));
      if (start < 0) return [];
      const end = words.findLastIndex((word) => !isKnown(word));
      return [words.slice(start, end + 1).join(" ")];
    })
    .join(", ");
}

/** The first free name for a template: as proposed, then with its code, then numbered. */
export function freeTemplateName(
  wanted: { name: string; code: string | null },
  taken: ReadonlySet<string>,
  max: number,
): string {
  const free = (name: string) => !taken.has(name.toLowerCase());
  const withSuffix = (suffix: string) => `${wanted.name.slice(0, max - suffix.length - 1).trimEnd()} ${suffix}`;
  const plain = wanted.name.slice(0, max).trimEnd();
  if (free(plain)) return plain;
  if (wanted.code && free(withSuffix(`(${wanted.code})`))) return withSuffix(`(${wanted.code})`);
  let number = 2;
  while (!free(withSuffix(`(${number})`))) number += 1;
  return withSuffix(`(${number})`);
}
