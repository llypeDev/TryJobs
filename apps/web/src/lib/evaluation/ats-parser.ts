/**
 * Deterministic Resume Fact Parser for TryJobs ATS.
 *
 * Extracts structured facts from candidate resumes (sections, work history,
 * non-overlapping date math, education credentials, skills, and certifications)
 * along with provenance tracking for every extracted fact.
 */

import type {
  DocumentExtractionMethod,
  ParsedResumeDocument,
} from "./parsing/document";
import { UNKNOWN_COMPANY } from "./evaluation-text";
import { foldText, isPortugueseText } from "./language";
import {
  classifyPortugueseEducation,
  detectPortugueseSection,
  expandPortugueseDates,
  isEducationStatusLine,
  isIncompleteEducation,
  isPersonalDataLine,
  labelledName,
  looksLikeCompany,
  looksLikeJobTitle,
  looksLikeNameLine,
  mayBeForeignHeading,
  parsePortugueseDuration,
  parseRoleLabels,
  portugueseTenureMonths,
  rankWhileStudying,
  splitInlineHeading,
  splitPortugueseRole,
  withoutDateText,
  withoutLeadingDate,
  withoutStateCodes,
} from "./portuguese-resume";

/** Version of the deterministic resume fact parser (Audit doc §5.1). Bump on parsing-behavior changes. */
export const RESUME_PARSER_VERSION = "parser-v4";
export interface TextProvenance {
  sourceType: "resume" | "job_description" | "application_qa" | "candidate_profile";
  section?: "experience" | "education" | "skills" | "summary" | "certifications" | "languages" | "header" | "other";
  rawText: string;
  charStart?: number;
  charEnd?: number;
  lineIndex?: number;
  /** Phase 4 (§6.1): layout-block identity for evidence highlighting (§22.5). */
  blockId?: string;
  /** Phase 4 (§6.1): 1-based source page for evidence highlighting. */
  pageNumber?: number;
}

export interface ParsedWorkPosition {
  id: string;
  title: string;
  company: string;
  location?: string;
  startYear?: number;
  startMonth?: number;
  endYear?: number;
  endMonth?: number;
  isCurrent: boolean;
  durationMonths: number | null;
  achievements: Array<{
    text: string;
    provenance: TextProvenance;
  }>;
  provenance: TextProvenance;
}

export interface ParsedEducationEntry {
  id: string;
  degreeName: string;
  normalizedLevel: "secondary" | "vocational" | "bachelor" | "master" | "doctorate" | "unknown";
  levelRank: number; // 0 = unknown, 1–5 recognized levels
  fieldOfStudy?: string;
  institution?: string;
  graduationYear?: number;
  provenance: TextProvenance;
}

export interface ParsedDeclaredSkill {
  name: string;
  category?: string;
  provenance: TextProvenance;
}

export interface EvaluationDateContext {
  referenceYear: number;
  referenceMonth: number; // 1-12
  referenceDateStr: string; // ISO date string e.g. "2026-09-19"
}

export function resolveDateContext(
  reference?: EvaluationDateContext | string | Date | number,
): EvaluationDateContext {
  if (!reference) {
    const now = new Date();
    return {
      referenceYear: now.getFullYear(),
      referenceMonth: now.getMonth() + 1,
      referenceDateStr: now.toISOString().slice(0, 10),
    };
  }
  if (typeof reference === "object" && "referenceYear" in reference) {
    return reference;
  }
  if (typeof reference === "number") {
    return {
      referenceYear: reference,
      referenceMonth: 12,
      referenceDateStr: `${reference}-12-31`,
    };
  }
  if (typeof reference === "string" && /^\d{4}-\d{2}-\d{2}/.test(reference)) {
    const parts = reference.slice(0, 10).split("-");
    return {
      referenceYear: Number(parts[0]),
      referenceMonth: Number(parts[1]),
      referenceDateStr: reference.slice(0, 10),
    };
  }
  const dateObj = reference instanceof Date ? reference : new Date(reference);
  const validDate = isNaN(dateObj.getTime()) ? new Date() : dateObj;
  return {
    referenceYear: validDate.getFullYear(),
    referenceMonth: validDate.getMonth() + 1,
    referenceDateStr: validDate.toISOString().slice(0, 10),
  };
}

export interface CandidateFactDocument {
  schemaVersion: 2;
  referenceDate: string;
  /** Phase 4 (§6.1): which extraction path produced the parsed text. */
  extractionMethod: DocumentExtractionMethod;
  /** Phase 4 (§6.4): document-extraction confidence — never match confidence. */
  extractionConfidence: number;
  contact: {
    fullName?: string;
    headline?: string;
    email?: string;
    location?: string;
    provenance?: TextProvenance;
  };
  workHistory: ParsedWorkPosition[];
  totalWorkDurationMonths: number;
  totalExperienceYears: number;
  workTimelineConfidence: "high" | "medium" | "low";
  education: ParsedEducationEntry[];
  highestEducation: ParsedEducationEntry | null;
  declaredSkills: ParsedDeclaredSkill[];
  certifications: Array<{ name: string; issuer?: string; year?: number; provenance: TextProvenance }>;
  languages: Array<{ language: string; proficiency?: string; provenance: TextProvenance }>;
  parsingDiagnostics: {
    unparsedSections: string[];
    lowConfidenceBlocks: string[];
  };
  /** Provider diagnostics are persisted with the facts for replay/review. */
  documentDiagnostics: string[];
  rawText: string;
}

const SECTION_PATTERNS = {
  experience:
    /^(?:(?:work|professional|employment|career)\s+)?(?:experience|history|positions|employment)\b|^(?:experiencia(?:\s+laboral|\s+profesional)?|historial\s+laboral|trayectoria(?:\s+laboral)?)\b/i,
  education:
    /^(?:education|academic\s+(?:background|history)|qualifications|studies)\b|^(?:educaci[oó]n|formaci[oó]n(?:\s+acad[eé]mica)?|estudios(?:\s+universitarios)?)\b/i,
  skills:
    /^(?:(?:technical\s+|core\s+|key\s+)?skills|technologies|competencies|tools\s+&\s+technologies)\b|^(?:habilidades(?:\s+t[eé]cnicas)?|competencias|conocimientos(?:\s+t[eé]cnicos)?|herramientas|tecnolog[ií]as)\b/i,
  summary:
    /^(?:professional\s+summary|summary|profile|about\s+me|overview|executive\s+summary)\b|^(?:resumen(?:\s+profesional)?|perfil(?:\s+profesional)?|sobre\s+m[ií])\b/i,
  certifications:
    /^(?:certifications?|licenses?|certificates?|credentials?)\b|^(?:certificaciones|cursos|diplomados)\b/i,
  languages:
    /^(?:languages?|idiomas)\b/i,
};

/**
 * Month names (EN/ES/PT/FR/DE, short and long), lowercase and accent-free: the
 * matcher normalizes input with `foldText` before looking names up.
 */
const MONTH_NAMES: Record<number, string[]> = {
  1: ["jan", "january", "ene", "enero", "janeiro", "janv", "janvier", "januar", "janner"],
  2: ["feb", "february", "febrero", "fev", "fevereiro", "fevr", "fevrier", "februar"],
  3: ["mar", "march", "marzo", "marco", "mars", "marz"],
  4: ["apr", "april", "abr", "abril", "avr", "avril"],
  5: ["may", "mayo", "mai", "maio"],
  6: ["jun", "june", "junio", "junho", "juin", "juni"],
  7: ["jul", "july", "julio", "julho", "juil", "juillet", "juli"],
  8: ["aug", "august", "ago", "agosto", "aout"],
  9: ["sep", "sept", "september", "septiembre", "setiembre", "set", "setembro", "septembre"],
  10: ["oct", "october", "octubre", "out", "outubro", "octobre", "okt", "oktober"],
  11: ["nov", "november", "noviembre", "novembro", "novembre"],
  12: ["dec", "december", "dic", "diciembre", "dez", "dezembro", "decembre", "dezember"],
};

const MONTHS: Record<string, number> = {};
for (const [num, names] of Object.entries(MONTH_NAMES)) {
  for (const name of names) MONTHS[name] = Number(num);
}

const MONTH_ALT = Object.keys(MONTHS)
  .sort((x, y) => y.length - x.length)
  .join("|");

/** "present" in the languages we parse (accent-free; matched against folded text). */
const PRESENT_ALT = [
  "present", "presente", "current", "currently", "now", "ongoing", "to date",
  "actualidad", "actualmente", "actual", "hoy", "al presente",
  "atualmente", "atual", "atualidade", "hoje", "momento", "momento atual", "presente momento",
  "dias atuais", "dias de hoje", "data atual", "presente data",
  "aujourd'hui", "aujourdhui", "actuellement", "en cours", "a ce jour",
  "heute", "aktuell", "gegenwart", "bis heute", "derzeit",
].join("|");

const SINCE_ALT = "since|desde|depuis|seit|a partir de|a partir do";

function dateTokenSource(group: string): string {
  return (
    // A day may come first ("01/03/2020", "15 de maio de 2021"); only the month is kept.
    `(?:(?:(?:\\d{1,2}[\u00ba\u00b0o]?\\s+(?:de\\s+)?)?(?<m${group}>${MONTH_ALT})\\.?\\s*(?:,\\s*|del?\\s+|[/\\-]\\s*)?` +
    `|(?:\\d{1,2}[/.\\-])?(?<n${group}>\\d{1,2})\\s*[/.\\-]\\s*)?` +
    `(?<y${group}>(?:19|20)\\d{2}))`
  );
}

const RANGE_SEP =
  "\\s*(?:[-\\u2013\\u2014/]|\\b(?:to|until|till|a|al|ate|hasta|bis|au)\\b)\\s*(?:\\bate\\b\\s*)?(?:\\b(?:o|a|os|aos)\\b\\s*)?";

const DATE_RANGE_RE = new RegExp(
  `\\b${dateTokenSource("1")}${RANGE_SEP}(?:${dateTokenSource("2")}|(?<p>(?:${PRESENT_ALT}))(?![a-z]))`,
  "u",
);
const DATE_SINCE_RE = new RegExp(`\\b(?:${SINCE_ALT})\\s+${dateTokenSource("1")}`, "u");

type DateEndpoint = { year: number; month?: number };

export interface FoundDateRange {
  start: DateEndpoint;
  end: DateEndpoint | "present";
  /** Span in the original (unfolded) text. */
  index: number;
  length: number;
}

function endpointFrom(groups: Record<string, string | undefined>, key: string): DateEndpoint {
  const name = groups[`m${key}`];
  const num = groups[`n${key}`];
  let month: number | undefined;
  if (name) month = MONTHS[name];
  else if (num) {
    const n = Number(num);
    if (n >= 1 && n <= 12) month = n;
  }
  return { year: Number(groups[`y${key}`]), month };
}

/**
 * Locate a date range ("Jan 2020 - Mar 2022", "03/2020 - 05/2022",
 * "2019 - actualmente") or an open-ended start ("Since 2021", "Desde 2021") in
 * a line. Handles EN/ES/PT/FR/DE month names and "present" words.
 */
export function findDateRange(text: string): FoundDateRange | null {
  const folded = foldText(text);
  // Offsets are only trustworthy when folding preserved length.
  const sameLength = folded.length === text.length;

  const range = DATE_RANGE_RE.exec(folded);
  if (range?.groups) {
    const g = range.groups as Record<string, string | undefined>;
    return {
      start: endpointFrom(g, "1"),
      end: g.p ? "present" : endpointFrom(g, "2"),
      index: sameLength ? range.index : 0,
      length: sameLength ? range[0].length : text.length,
    };
  }
  const since = DATE_SINCE_RE.exec(folded);
  if (since?.groups) {
    const g = since.groups as Record<string, string | undefined>;
    return {
      start: endpointFrom(g, "1"),
      end: "present",
      index: sameLength ? since.index : 0,
      length: sameLength ? since[0].length : text.length,
    };
  }
  return null;
}

const DEGREE_LEVEL_HIERARCHY: Array<{
  level: ParsedEducationEntry["normalizedLevel"];
  rank: number;
  pattern: RegExp;
}> = [
  {
    level: "doctorate",
    rank: 5,
    pattern: /\b(ph\.?\s?d|doctor(?:ate|al)?|doctorado|d\.phil)\b/i,
  },
  {
    level: "master",
    rank: 4,
    pattern: /\b(master'?s?|m\.?\s?sc|m\.?\s?a|m\.?\s?b\.?\s?a|mag[ií]ster|maestr[ií]a|postgrad(?:uate)?|posgrado)\b/i,
  },
  {
    level: "bachelor",
    rank: 3,
    pattern: /\b(bachelor'?s?|b\.?\s?sc|b\.?\s?a|b\.?\s?eng|b\.?\s?tech|undergraduate|licenciatura|licenciad[oa]|ingenier[ií]a|ingenier[oa]|t[ií]tulo\s+profesional|grado\s+universitario)\b/i,
  },
  {
    level: "vocational",
    rank: 2,
    // "diploma" must not hijack "High School Diploma" (secondary, rank 1).
    pattern: /\b(associate'?s?\s+degree|t[eé]cnico(?:\s+superior|\s+profesional)?|technician|formaci[oó]n\s+profesional|fp|(?<!high\s+school\s+)diploma)\b/i,
  },
  {
    level: "secondary",
    rank: 1,
    pattern: /\b(high\s+school|secondary\s+school|bachillerato|secundaria|educaci[oó]n\s+media)\b/i,
  },
];

export function cleanLine(line: string): string {
  return line
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00A0/g, " ")
    .trim();
}

export function isBulletLine(line: string): boolean {
  const trimmed = line.trim();
  return (
    /^[\s•\-\*–—·\u2022\u25E6\u2023\u2043\u2219]+/.test(line) ||
    /^\s*\d+[\.\)]\s+/.test(trimmed) ||
    (line.startsWith("  ") && trimmed.length > 20)
  );
}

export function cleanBullet(line: string): string {
  return cleanLine(line)
    .replace(/^[\s•\-\*–—·\u2022\u25E6\u2023\u2043\u2219]+\s*/, "")
    .replace(/^\d+[\.\)]\s*/, "")
    .trim();
}

export function parseDateInterval(
  text: string,
  referenceDateOrContext?: EvaluationDateContext | string | Date | number,
): {
  startYear?: number;
  startMonth?: number;
  endYear?: number;
  endMonth?: number;
  isCurrent: boolean;
  durationMonths: number;
} | null {
  const dateCtx = referenceDateOrContext && typeof referenceDateOrContext === "object" && "referenceYear" in referenceDateOrContext
    ? referenceDateOrContext
    : resolveDateContext(referenceDateOrContext);

  const cleaned = cleanLine(text);

  const found = findDateRange(cleaned);
  if (found) {
    const isNow = found.end === "present";
    const startYear = found.start.year;
    const startMonth = found.start.month;
    const endYear = isNow ? dateCtx.referenceYear : (found.end as DateEndpoint).year;
    const endMonth = isNow
      ? startMonth ? dateCtx.referenceMonth : undefined
      : (found.end as DateEndpoint).month;

    if (endYear >= startYear) {
      let months: number;
      if (startMonth && endMonth) {
        months = (endYear - startYear) * 12 + (endMonth - startMonth);
      } else {
        months = (endYear - startYear) * 12;
      }
      return {
        startYear,
        startMonth,
        endYear,
        endMonth,
        isCurrent: isNow,
        durationMonths: Math.max(1, months),
      };
    }
  }

  // Single year in parentheses or standalone
  const singleYear = cleaned.match(/\b(19\d{2}|20\d{2})\b/);
  if (singleYear) {
    const year = Number(singleYear[1]);
    return {
      startYear: year,
      endYear: year,
      isCurrent: false,
      durationMonths: 12,
    };
  }

  return null;
}

/** Remove the date expression (and anything after it) from a role header line. */
function stripDateFromHeader(cleaned: string): string {
  let text = cleaned.replace(/\s*\([^)]*(?:19\d{2}|20\d{2})[^)]*\)/g, " ");
  const found = findDateRange(text);
  if (found) {
    const before = text.slice(0, found.index).replace(/[\s|,:;\-(\[]+$/, "").trim();
    const after = text.slice(found.index + found.length).replace(/^[\s|,:;\-)\]]+/, "").trim();
    text = before.length >= 2 ? before : after;
  }
  return text.replace(/\s+/g, " ").replace(/[\s|,:;\-]+$/, "").trim();
}

export function parseRoleHeader(
  line: string,
  referenceDateOrContext?: EvaluationDateContext | string | Date | number,
): {
  title: string;
  company: string;
  interval: ReturnType<typeof parseDateInterval>;
} | null {
  const cleaned = cleanLine(line);
  if (!cleaned || isBulletLine(line)) return null;

  const interval = parseDateInterval(cleaned, referenceDateOrContext);

  const textWithoutDate = stripDateFromHeader(cleaned);

  const separatorMatch = textWithoutDate.match(/\s*(?:—|–|-|\||\bat\b|@|,)\s*/i);
  if (separatorMatch && separatorMatch.index !== undefined) {
    const part1 = textWithoutDate.slice(0, separatorMatch.index).trim();
    const part2 = textWithoutDate.slice(separatorMatch.index + separatorMatch[0].length).trim();
    if (part1.length >= 2 && part2.length >= 2) {
      return { title: part1, company: part2, interval };
    }
  }

  if (interval && textWithoutDate.length >= 3) {
    return { title: textWithoutDate, company: UNKNOWN_COMPANY, interval };
  }

  return null;
}

type ResumeSection = keyof typeof SECTION_PATTERNS | "header";

function detectSection(line: string, portuguese: boolean): ResumeSection | null {
  if (portuguese) {
    const section = detectPortugueseSection(line);
    if (section) return section;
    if (!mayBeForeignHeading(line)) return null;
  }
  const cleaned = cleanLine(line).replace(/^#+\s*/, "").replace(/[:\-_]+$/, "").trim();
  if (!cleaned || cleaned.length > 45) return null;
  for (const [key, regex] of Object.entries(SECTION_PATTERNS) as Array<[keyof typeof SECTION_PATTERNS, RegExp]>) {
    if (regex.test(cleaned)) return key;
  }
  return null;
}

/**
 * Parses raw resume plain text into structured candidate facts.
 */
/**
 * Calculates the contiguous non-overlapping union of work intervals in months.
 */
export function unionWorkIntervals(
  roles: Array<{
    startYear?: number;
    startMonth?: number;
    endYear?: number;
    endMonth?: number;
    durationMonths?: number | null;
  }>,
): number {
  const validIntervals = roles
    .filter((r) => r.startYear && r.endYear && r.endYear >= r.startYear)
    .map((r) => ({
      start: r.startYear! * 12 + (r.startMonth ?? 0),
      end: r.endYear! * 12 + (r.endMonth ?? 0),
    }))
    .sort((a, b) => a.start - b.start);

  if (validIntervals.length === 0) {
    return roles.reduce((sum, r) => sum + (r.durationMonths ?? 0), 0);
  }

  let mergedSpan = 0;
  let curStart = validIntervals[0]!.start;
  let curEnd = validIntervals[0]!.end;

  for (let j = 1; j < validIntervals.length; j++) {
    const next = validIntervals[j]!;
    if (next.start <= curEnd) {
      curEnd = Math.max(curEnd, next.end);
    } else {
      mergedSpan += curEnd - curStart;
      curStart = next.start;
      curEnd = next.end;
    }
  }
  mergedSpan += curEnd - curStart;
  return mergedSpan;
}

/**
 * One addressable source line. The plain-text path synthesizes these from raw
 * lines; the document path derives them from ordered layout blocks so every
 * fact carries block/page provenance (§6.1, §22.5).
 */
export interface SourceLine {
  cleaned: string;
  raw: string;
  lineIndex: number;
  blockId?: string;
  pageNumber?: number;
}

/**
 * Parses raw resume plain text into structured candidate facts.
 * Plain text is the `text_layer` extraction path (§6.1).
 */
export function parseResumeFacts(
  text: string,
  referenceDate?: EvaluationDateContext | string | Date | number,
): CandidateFactDocument {
  const sourceLines = text
    .split(/\r?\n/)
    .map((raw, lineIndex) => ({ cleaned: cleanLine(raw), raw, lineIndex }));
  return parseSourceLines(sourceLines, text, resolveDateContext(referenceDate), {
    extractionMethod: "text_layer",
    extractionConfidence: 1,
    diagnostics: [],
  });
}

/**
 * Parses a layout-aware document into structured candidate facts.
 * Blocks are consumed in `order` (reading order, §6.2); every fact keeps its
 * source block/page for evidence highlighting. Behavior on single-column
 * text-layer documents is identical to `parseResumeFacts`.
 */
export function parseDocumentFacts(
  doc: ParsedResumeDocument,
  referenceDate?: EvaluationDateContext | string | Date | number,
): CandidateFactDocument {
  const ordered = [...doc.blocks].sort((a, b) => a.order - b.order);
  const sourceLines: SourceLine[] = [];
  for (const block of ordered) {
    for (const raw of block.text.split(/\r?\n/)) {
      sourceLines.push({
        cleaned: cleanLine(raw),
        raw,
        lineIndex: sourceLines.length,
        blockId: block.id,
        pageNumber: block.page,
      });
    }
  }
  return parseSourceLines(sourceLines, doc.plainText, resolveDateContext(referenceDate), {
    extractionMethod: doc.extractionMethod,
    extractionConfidence: doc.extractionConfidence,
    diagnostics: doc.diagnostics,
  });
}

type WorkInterval = NonNullable<ReturnType<typeof parseDateInterval>>;

/**
 * Reads the jobs of a Portuguese resume. Besides "title - company - dates" on
 * one line, Brazilian resumes label each field ("Empresa:", "Cargo:",
 * "Período:") or put employer, title and dates on lines of their own.
 */
class PortugueseJobReader {
  private readonly jobs: ParsedWorkPosition[] = [];
  private current: ParsedWorkPosition | null = null;
  /** Plain lines since the last bullet or date: an employer or a title may turn out to be among them. */
  private recent: Array<{ text: string; provenance: TextProvenance }> = [];
  /** Dates that came before the job they belong to. */
  private pendingDates: WorkInterval | null = null;

  constructor(private readonly dateCtx: EvaluationDateContext) {}

  get hasJobs(): boolean {
    return this.current !== null;
  }

  finish(): ParsedWorkPosition[] {
    this.close();
    return this.jobs;
  }

  read(line: string, isBullet: boolean, provenance: TextProvenance): void {
    const text = isBullet ? cleanBullet(line) : line;
    const labels = parseRoleLabels(text);
    if (labels) {
      for (const { label, value } of labels) this.readLabel(label, value, provenance);
      this.recent = [];
      return;
    }
    if (isBullet) {
      this.addTask(text, provenance);
      this.recent = [];
      return;
    }

    const dated = expandPortugueseDates(line);
    const dates = this.datesIn(dated);
    const rest = dates ? withoutDateText(dated, dates.text) : dated;
    if (dates && rest.length < 2) {
      this.placeDates(dates.interval);
      this.recent = [];
      return;
    }
    const role = splitPortugueseRole(rest, dates !== null);
    if (role) {
      this.openFromHeader(role, dates?.interval ?? null, provenance);
      this.recent = [];
      return;
    }
    this.readPlainLine(line, provenance);
  }

  private readLabel(
    label: NonNullable<ReturnType<typeof parseRoleLabels>>[number]["label"],
    value: string,
    provenance: TextProvenance,
  ): void {
    const job = this.current;
    switch (label) {
      case "company":
        if (!value) return;
        if (job && job.company === UNKNOWN_COMPANY && job.achievements.length === 0) job.company = value;
        else this.open({ title: "", company: value }, null, provenance);
        return;
      case "title":
        if (!value) return;
        if (job && !job.title) job.title = value;
        else if (job && job.company === UNKNOWN_COMPANY && job.achievements.length === 0 && !looksLikeJobTitle(job.title)) {
          // The line above was the employer: "Lojas Exemplo (2018 - 2021)".
          job.company = job.title;
          job.title = value;
        } else {
          const above = this.recent[this.recent.length - 1]?.text;
          const employerAbove =
            above && looksLikeNameLine(above) && !looksLikeJobTitle(above) &&
            (!job || looksLikeCompany(above) || above === above.toUpperCase());
          if (employerAbove) this.removeTask(above);
          // Another title under the same employer is a promotion, not an unknown company.
          const company = employerAbove ? above : job && job.company !== UNKNOWN_COMPANY ? job.company : null;
          this.open({ title: value, company }, null, provenance);
        }
        return;
      case "period": {
        const dates = this.datesIn(expandPortugueseDates(value));
        if (dates) this.placeDates(dates.interval);
        else this.setDuration(value);
        return;
      }
      case "duration":
        this.setDuration(value);
        return;
      case "start": {
        const start = this.datesIn(expandPortugueseDates(value), true)?.interval;
        if (!start?.startYear) return;
        // Still employed until an end date says otherwise.
        const open = parseDateInterval(
          `${start.startMonth ? `${start.startMonth}/` : ""}${start.startYear} - atual`,
          this.dateCtx,
        );
        if (open) this.placeDates(open);
        return;
      }
      case "end": {
        const end = this.datesIn(expandPortugueseDates(value), true)?.interval;
        if (!job?.startYear || !end?.endYear) return;
        const month = end.startMonth ?? end.endMonth;
        const closed = parseDateInterval(
          `${job.startMonth ? `${job.startMonth}/` : ""}${job.startYear} - ${month ? `${month}/` : ""}${end.endYear}`,
          this.dateCtx,
        );
        if (closed) this.setDates(job, closed);
        return;
      }
      case "tasks":
        this.addTask(value, provenance);
        return;
      case "ignore":
        return;
    }
  }

  /** A date range in the line, or a lone year written as a date rather than inside a sentence. */
  private datesIn(line: string, single = false): { interval: WorkInterval; text: string } | null {
    const cleaned = cleanLine(line);
    const range = findDateRange(cleaned);
    const interval = parseDateInterval(cleaned, this.dateCtx);
    if (!interval) return null;
    if (range) return { interval, text: cleaned.slice(range.index, range.index + range.length) };
    const month = /\b(?:\d{1,2}\/)?(\d{1,2})\/((?:19|20)\d{2})\b/.exec(cleaned);
    if (single) return { interval: month ? { ...interval, startMonth: Number(month[1]) } : interval, text: cleaned };
    const year = /\(\s*(?:19|20)\d{2}\s*\)|(?:^|[-|,]\s*)(?:19|20)\d{2}$/.exec(cleaned);
    return year ? { interval, text: year[0] } : null;
  }

  private open(
    role: { title: string; company: string | null },
    interval: WorkInterval | null,
    provenance: TextProvenance,
  ): void {
    this.close();
    this.current = {
      id: "",
      title: role.title,
      company: role.company ?? UNKNOWN_COMPANY,
      isCurrent: false,
      durationMonths: null,
      achievements: [],
      provenance,
    };
    const dates = interval ?? this.pendingDates;
    this.pendingDates = null;
    if (dates) this.setDates(this.current, dates);
  }

  private openFromHeader(
    role: { title: string; company: string | null },
    interval: WorkInterval | null,
    provenance: TextProvenance,
  ): void {
    let company = role.company;
    const above = this.recent[this.recent.length - 1];
    const job = this.current;
    if (!company && looksLikeJobTitle(role.title)) {
      if (above && looksLikeNameLine(above.text) && !looksLikeJobTitle(above.text)) {
        // "Lojas Exemplo" on the line above "Vendedor - 03/2018 a 05/2021".
        company = above.text;
        this.removeTask(above.text);
      } else if (job && !job.startYear && job.achievements.length === 0 && !looksLikeJobTitle(job.title)) {
        // "Lojas Exemplo - Porto Alegre" was read as a job of its own.
        company = job.title;
        this.current = null;
      }
    }
    this.open({ title: role.title, company }, interval, provenance);
  }

  private readPlainLine(line: string, provenance: TextProvenance): void {
    const job = this.current;
    if (job && job.company === UNKNOWN_COMPANY && job.achievements.length === 0 && looksLikeNameLine(line)) {
      if (looksLikeJobTitle(line) && !looksLikeJobTitle(job.title)) {
        job.company = job.title;
        job.title = line;
        return;
      }
      if (looksLikeCompany(line) && looksLikeJobTitle(job.title)) {
        job.company = line;
        return;
      }
    }
    this.addTask(line, provenance);
    this.recent.push({ text: line, provenance });
  }

  /** Dates on a line of their own: they belong to the job just opened, to the names above, or to the next job. */
  private placeDates(interval: WorkInterval): void {
    const job = this.current;
    const names = this.recent.slice(-2).filter((item) => looksLikeNameLine(item.text));
    const titleAbove = names.some((item) => looksLikeJobTitle(item.text));
    if (job && !job.startYear && !titleAbove && job.achievements.length === this.recent.length) {
      this.setDates(job, interval);
      return;
    }
    if (names.length > 0) {
      this.openFromNames(names, interval);
      return;
    }
    if (job && !job.startYear) this.setDates(job, interval);
    else this.pendingDates = interval;
  }

  private openFromNames(names: typeof this.recent, interval: WorkInterval | null): void {
    const titleAt = names.findLastIndex((item) => looksLikeJobTitle(item.text));
    const title = names[titleAt >= 0 ? titleAt : names.length - 1]!;
    const employer = names.find((item) => item !== title && !looksLikeJobTitle(item.text));
    for (const item of employer ? [title, employer] : [title]) this.removeTask(item.text);
    this.open({ title: title.text, company: employer?.text ?? null }, interval, title.provenance);
  }

  private setDates(job: ParsedWorkPosition, interval: WorkInterval): void {
    job.startYear = interval.startYear;
    job.startMonth = interval.startMonth;
    job.endYear = interval.endYear;
    job.endMonth = interval.endMonth;
    job.isCurrent = interval.isCurrent;
    job.durationMonths = interval.durationMonths;
  }

  private setDuration(value: string): void {
    const months = parsePortugueseDuration(value);
    if (!months) return;
    const names = this.recent.slice(-2).filter((item) => looksLikeNameLine(item.text));
    if (names.some((item) => looksLikeJobTitle(item.text))) this.openFromNames(names, null);
    if (this.current && !this.current.startYear) this.current.durationMonths = months;
  }

  private addTask(text: string, provenance: TextProvenance): void {
    if (this.current && text.length > 5) this.current.achievements.push({ text, provenance });
  }

  private removeTask(text: string): void {
    const tasks = this.current?.achievements;
    if (tasks?.[tasks.length - 1]?.text === text) tasks.pop();
    else if (tasks?.[tasks.length - 2]?.text === text) tasks.splice(tasks.length - 2, 1);
  }

  private close(): void {
    const job = this.current;
    this.current = null;
    if (!job) return;
    if (!job.title) {
      job.title = job.company;
      job.company = UNKNOWN_COMPANY;
    }
    job.id = `role:${this.jobs.length + 1}`;
    this.jobs.push(job);
  }
}

function parseSourceLines(
  sourceLines: SourceLine[],
  fullText: string,
  dateCtx: EvaluationDateContext,
  extraction: {
    extractionMethod: DocumentExtractionMethod;
    extractionConfidence: number;
    diagnostics: string[];
  },
): CandidateFactDocument {
  const portuguese = isPortugueseText(fullText);
  let currentSection = "header" as ResumeSection;

  let headerName: string | undefined;
  let headline: string | undefined;
  const contactParts: string[] = [];

  const workHistory: ParsedWorkPosition[] = [];
  let currentWork: ParsedWorkPosition | null = null;
  const portugueseJobs = portuguese ? new PortugueseJobReader(dateCtx) : null;

  const education: ParsedEducationEntry[] = [];
  const declaredSkills: ParsedDeclaredSkill[] = [];
  const certifications: CandidateFactDocument["certifications"] = [];
  const languages: CandidateFactDocument["languages"] = [];

  for (let i = 0; i < sourceLines.length; i++) {
    const sourceLine = sourceLines[i]!;
    let line: string = sourceLine.cleaned;
    if (!line) continue;

    const inline: ReturnType<typeof splitInlineHeading> = portuguese ? splitInlineHeading(line) : null;
    const inlineHeading: typeof inline =
      inline?.describesJob && currentSection === "experience" && portugueseJobs?.hasJobs ? null : inline;
    const detected: ResumeSection | null = inlineHeading?.section ?? detectSection(line, portuguese);
    if (detected) {
      if (currentWork) {
        workHistory.push(currentWork);
        currentWork = null;
      }
      currentSection = detected;
      if (!inlineHeading) continue;
      line = inlineHeading.content;
    }

    const provenance: TextProvenance = {
      sourceType: "resume",
      section: currentSection === "header" ? "header" : currentSection,
      rawText: line,
      lineIndex: i,
      ...(sourceLine.blockId ? { blockId: sourceLine.blockId } : {}),
      ...(sourceLine.pageNumber ? { pageNumber: sourceLine.pageNumber } : {}),
    };

    if (currentSection === "header") {
      const named = portuguese ? labelledName(line) : null;
      if (named) {
        headerName ??= named;
        continue;
      }
      if (portuguese && isPersonalDataLine(line)) {
        contactParts.push(line);
        continue;
      }
      if (!headerName && /^[a-zA-ZÀ-ÿ\s.'-]{3,50}$/.test(line)) {
        headerName = line;
      } else if (!headline && !/@|\.com|\d{4}/.test(line)) {
        headline = line;
      } else if (/@|\.com|\+|http|\/|phone|tel/i.test(line)) {
        contactParts.push(line);
      }
      continue;
    }

    if (currentSection === "experience" && portugueseJobs) {
      portugueseJobs.read(line, isBulletLine(sourceLine.raw ?? line), provenance);
      continue;
    }

    if (currentSection === "experience") {
      const isBullet = isBulletLine(sourceLine.raw ?? line);
      const parsedHeader = !isBullet ? parseRoleHeader(line, dateCtx) : null;

      if (parsedHeader) {
        if (currentWork) workHistory.push(currentWork);
        currentWork = {
          id: `role:${workHistory.length + 1}`,
          title: parsedHeader.title,
          company: parsedHeader.company,
          startYear: parsedHeader.interval?.startYear,
          startMonth: parsedHeader.interval?.startMonth,
          endYear: parsedHeader.interval?.endYear,
          endMonth: parsedHeader.interval?.endMonth,
          isCurrent: parsedHeader.interval?.isCurrent ?? false,
          durationMonths: parsedHeader.interval?.durationMonths ?? null,
          achievements: [],
          provenance,
        };
      } else if (currentWork) {
        const bulletText = cleanBullet(line);
        if (bulletText.length > 5) {
          currentWork.achievements.push({
            text: bulletText,
            provenance,
          });
        }
      }
      continue;
    }

    if (currentSection === "education") {
      const cleanedEntry = cleanBullet(line);
      const previous = education[education.length - 1];
      if (portuguese && previous && isEducationStatusLine(cleanedEntry)) {
        const lowered = rankWhileStudying(previous.levelRank);
        previous.normalizedLevel = lowered.level;
        previous.levelRank = lowered.rank;
        continue;
      }
      if (cleanedEntry.length > 5) {
        // Default unknown/0 until an explicit degree pattern matches (C1).
        // Never invent bachelor just because an education line exists.
        let level: ParsedEducationEntry["normalizedLevel"] = "unknown";
        let levelRank = 0;

        const dates = portuguese ? findDateRange(cleanedEntry) : null;
        const inProgress =
          dates !== null && (dates.end === "present" || dates.end.year > dateCtx.referenceYear);
        const inPortuguese = portuguese ? classifyPortugueseEducation(cleanedEntry, { inProgress }) : null;
        if (inPortuguese) {
          level = inPortuguese.level;
          levelRank = inPortuguese.rank;
        } else {
          const degreeText = portuguese ? withoutStateCodes(cleanedEntry) : cleanedEntry;
          for (const def of DEGREE_LEVEL_HIERARCHY) {
            if (def.pattern.test(degreeText)) {
              const unfinished = portuguese && (inProgress || isIncompleteEducation(cleanedEntry));
              const lowered = unfinished ? rankWhileStudying(def.rank) : null;
              level = lowered?.level ?? def.level;
              levelRank = lowered?.rank ?? def.rank;
              break;
            }
          }
        }

        const yearMatch = cleanedEntry.match(/\b(19\d{2}|20\d{2})\b/g);
        const gradYear = yearMatch ? Number(yearMatch[yearMatch.length - 1]) : undefined;

        const parts = (portuguese ? withoutLeadingDate(cleanedEntry) : cleanedEntry)
          .replace(/\s*\([^)]*(?:19\d{2}|20\d{2})[^)]*\)/g, "")
          // "Pós-graduação" is one word.
          .replace(/\s*[·•]\s*$/, "")
          .split(portuguese ? /\s+(?:—|–|-)\s+|\s*[,|;]\s*/ : /\s*(?:—|–|-|,)\s*/);

        const degreeName = parts[0]?.trim() || cleanedEntry;
        const institution = parts.slice(1).join(" — ").trim() || undefined;

        education.push({
          id: `edu:${education.length + 1}`,
          degreeName,
          normalizedLevel: level,
          levelRank,
          institution,
          graduationYear: gradYear,
          provenance,
        });
      }
      continue;
    }

    if (currentSection === "skills") {
      const bulletText = cleanBullet(line);
      if (bulletText.length > 1) {
        declaredSkills.push({
          name: bulletText,
          provenance,
        });
      }
      continue;
    }

    if (currentSection === "certifications") {
      const bulletText = cleanBullet(line);
      if (bulletText.length > 2) {
        certifications.push({
          name: bulletText,
          provenance,
        });
      }
      continue;
    }

    if (currentSection === "languages") {
      const bulletText = cleanBullet(line);
      if (bulletText.length > 2) {
        languages.push({
          language: bulletText,
          provenance,
        });
      }
      continue;
    }
  }

  if (currentWork) workHistory.push(currentWork);
  if (portugueseJobs) workHistory.push(...portugueseJobs.finish());

  // Union of non-overlapping intervals in months
  let totalWorkDurationMonths = 0;
  let workTimelineConfidence: CandidateFactDocument["workTimelineConfidence"] = "high";

  if (workHistory.length > 0) {
    totalWorkDurationMonths = unionWorkIntervals(workHistory);
    if (portuguese && workHistory.some((role) => role.startYear)) {
      // "Período: 2 anos e 6 meses" has no dates to merge with the others.
      for (const role of workHistory) {
        if (!role.startYear) totalWorkDurationMonths += role.durationMonths ?? 0;
      }
    }
    if (totalWorkDurationMonths === 0) {
      workTimelineConfidence = "low";
      totalWorkDurationMonths = workHistory.reduce(
        (sum, r) => sum + (r.durationMonths ?? 18),
        0,
      );
    }
  }

  if (extraction.extractionMethod === "profile_only" || extraction.extractionConfidence < 0.5) {
    workTimelineConfidence = "low";
  }

  // Fallback explicit tenure text if 0
  if (totalWorkDurationMonths === 0) {
    const explicitMatch = fullText.match(
      /(\d{1,2})\+?\s*(?:years|yrs|year|años|año)\s*(?:of\s+)?(?:experience|experiencia)\b/i,
    );
    const stated = explicitMatch
      ? Number(explicitMatch[1]) * 12
      : portuguese
        ? portugueseTenureMonths(fullText)
        : null;
    if (stated) {
      totalWorkDurationMonths = stated;
      workTimelineConfidence = "medium";
    }
  }

  const highestEducation = education.length > 0
    ? [...education].sort((a, b) => b.levelRank - a.levelRank)[0] ?? null
    : null;

  return {
    schemaVersion: 2,
    referenceDate: dateCtx.referenceDateStr,
    extractionMethod: extraction.extractionMethod,
    extractionConfidence: extraction.extractionConfidence,
    contact: {
      fullName: headerName,
      headline,
      email: contactParts.find((p) => p.includes("@")),
      location: contactParts.find((p) => p.includes(",") && !p.includes("@")),
    },
    workHistory,
    totalWorkDurationMonths,
    totalExperienceYears: Math.round((totalWorkDurationMonths / 12) * 10) / 10,
    workTimelineConfidence,
    education,
    highestEducation,
    declaredSkills,
    certifications,
    languages,
    parsingDiagnostics: {
      unparsedSections: [],
      lowConfidenceBlocks: [],
    },
    documentDiagnostics: extraction.diagnostics,
    rawText: fullText,
  };
}
