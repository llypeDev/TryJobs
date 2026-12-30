/**
 * Client-safe rules for the Pandapé migration: vacancy statuses, the stage-kind
 * suggestions for Pandapé's process folders, how a folder list becomes a TryJobs
 * pipeline, and the column presets of Pandapé's candidate export.
 * No server imports.
 */
import type { StageKind } from "@tryjobs/db/stage-kind";

/** Most processes one migration step may load folders for or create. */
export const MAX_PANDAPE_SELECTION = 200;

/** Pandapé `VacancyStatus` values (Vacancy/List). */
export const PANDAPE_VACANCY_STATUSES = {
  1: "pendingPublication",
  2: "published",
  3: "deactivated",
  4: "deleted",
  5: "requested",
  6: "assigned",
  7: "expired",
} as const;

export type PandapeVacancyStatusKey =
  | (typeof PANDAPE_VACANCY_STATUSES)[keyof typeof PANDAPE_VACANCY_STATUSES]
  | "unknown";

export function pandapeStatusKey(status: number): PandapeVacancyStatusKey {
  return PANDAPE_VACANCY_STATUSES[status as keyof typeof PANDAPE_VACANCY_STATUSES] ?? "unknown";
}

/**
 * The status a migrated job starts in. Nothing goes live by surprise: open and
 * pending Pandapé processes become drafts to review and publish, and ended
 * ones (deactivated, deleted, expired) are imported closed.
 */
export function tryjobsStatusForPandape(status: number): "draft" | "closed" {
  return status === 3 || status === 4 || status === 7 ? "closed" : "draft";
}

/** Stage kinds a Pandapé folder can map to ("withdrawn" has no Pandapé equivalent). */
export const PANDAPE_STAGE_KINDS = [
  "applied",
  "screening",
  "interview",
  "offer",
  "hired",
  "rejected",
  "custom",
] as const satisfies readonly StageKind[];
export type PandapeStageKind = (typeof PANDAPE_STAGE_KINDS)[number];

export function isPandapeStageKind(value: unknown): value is PandapeStageKind {
  return (PANDAPE_STAGE_KINDS as readonly unknown[]).includes(value);
}

/** Lower case, no accents, single spaces: for matching names and headers. */
export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[_\-/|.:()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeFolderName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

const STAGE_KIND_RULES: ReadonlyArray<[RegExp, PandapeStageKind]> = [
  // Whoever turned an invitation or an offer down is in neither of those stages.
  [/\b(recusou|recusaram)\b/, "custom"],
  [/\b(descart|reprov|recusad|rejeitad|eliminad|desclassificad|nao aprovad|desist)/, "rejected"],
  [/\b(contratad|admitid|admissao|efetivad|hired)/, "hired"],
  [/\b(proposta|oferta|offer)/, "offer"],
  [/\b(entrevista|entervista|dinamica|painel|gestor|interview)/, "interview"],
  // "PI" on its own is a survey to answer. With "Entrevista" beside it, the rule above wins.
  [
    /\b(triagem|teste|prova|avaliac|questionario|analise|curricul|screening|pre selec|pi\b|exame(?! (admissional|medico|ocupacional|toxicologico)))/,
    "screening",
  ],
  [/\b(lead|inscrit|candidat|recebid|novo|applied|cadastr)/, "applied"],
];

function kindFromName(foldedName: string): PandapeStageKind {
  return STAGE_KIND_RULES.find(([pattern]) => pattern.test(foldedName))?.[1] ?? "custom";
}

/** The phases of a process, in the order candidates go through them. */
const PHASES: readonly PandapeStageKind[] = ["applied", "screening", "interview", "offer"];

/**
 * A suggested kind for each folder of some processes, by folded name. Only a
 * starting point shown in the mapping step: what the importer confirms is
 * stored as the stage's kind, and TryJobs never reads meaning from the name
 * afterwards.
 *
 * The name comes first, then the place. "Avaliação" before the interviews is
 * screening; after them, calling it that would send candidates back a phase,
 * so it is another step. The same goes for "Admissão" on the way to
 * "Contratados". A folder that is out of place in at least half of the
 * processes that use it counts as such.
 */
export function suggestPandapeStageKinds(
  folderLists: readonly (readonly PandapeFolder[])[],
): Map<string, PandapeStageKind> {
  const found = new Map<string, { kind: PandapeStageKind; uses: number; outOfPlace: number }>();
  for (const folders of folderLists) {
    const keys = new Set([...folders].sort((a, b) => a.sort - b.sort).map((folder) => foldText(folder.name)));
    const stages = [...keys].filter(Boolean).map((key) => ({ key, kind: kindFromName(key) }));
    const lastHired = stages.findLast((stage) => stage.kind === "hired")?.key;
    let reached = 0;
    for (const { key, kind } of stages) {
      const phase = PHASES.indexOf(kind);
      // An interview is one wherever it stands, and so is an offer.
      const outOfPlace =
        kind === "hired" ? key !== lastHired : (kind === "applied" || kind === "screening") && phase < reached;
      reached = Math.max(reached, phase);
      const entry = found.get(key) ?? { kind, uses: 0, outOfPlace: 0 };
      found.set(key, {
        kind,
        uses: entry.uses + 1,
        outOfPlace: entry.outOfPlace + (outOfPlace ? 1 : 0),
      });
    }
  }
  return new Map(
    [...found].map(([key, { kind, uses, outOfPlace }]) => [key, outOfPlace * 2 >= uses ? "custom" : kind]),
  );
}

export function isTerminalPandapeKind(kind: PandapeStageKind): boolean {
  return kind === "hired" || kind === "rejected";
}

export type PandapeFolder = { name: string; sort: number };

/** Distinct folder names across processes, in the order they first appear. */
export function distinctFolderNames(folderLists: readonly (readonly PandapeFolder[])[]): string[] {
  const names = new Map<string, number>();
  for (const folders of folderLists) {
    for (const folder of folders) {
      const name = normalizeFolderName(folder.name);
      if (!name) continue;
      names.set(name, Math.min(names.get(name) ?? Number.MAX_SAFE_INTEGER, folder.sort));
    }
  }
  return [...names.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Whether a Pandapé text already is HTML, rather than plain text. */
export function isHtmlText(text: string): boolean {
  return /<\/?(p|br|ul|ol|li|strong|b|em|i|u|h[1-6]|div|span|a|table|tr|td)\b[^>]*>/i.test(text);
}

/**
 * Pandapé descriptions arrive as HTML or as plain text. Plain text becomes
 * paragraphs; HTML is kept for the server to sanitize like any job description.
 */
export function pandapeDescriptionHtml(description: string | null | undefined): string {
  const text = (description ?? "").trim();
  if (!text) return "";
  if (isHtmlText(text)) return text;
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => `<p>${escapeHtml(paragraph.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** Column headers of Pandapé's candidate export that name the process (vacancy). */
export const PANDAPE_VACANCY_HEADERS = [
  "vaga",
  "processo",
  "processo seletivo",
  "nome da vaga",
  "titulo da vaga",
  "cargo da vaga",
  "id vaga",
  "id da vaga",
  "idvacancy",
  "codigo da vaga",
  "referencia da vaga",
];

/** Column headers of Pandapé's candidate export that name the candidate's folder. */
export const PANDAPE_STAGE_HEADERS = [
  "etapa",
  "etapa atual",
  "pasta",
  "fase",
  "status da candidatura",
  "situacao",
];

/** The process and folder columns of a Pandapé export, when present. */
export function findPandapeColumns(headers: readonly string[]): { vacancy?: number; stage?: number } {
  const folded = headers.map(foldText);
  const vacancy = folded.findIndex((header) => PANDAPE_VACANCY_HEADERS.includes(header));
  const stage = folded.findIndex((header) => PANDAPE_STAGE_HEADERS.includes(header));
  return {
    ...(vacancy >= 0 ? { vacancy } : {}),
    ...(stage >= 0 ? { stage } : {}),
  };
}
