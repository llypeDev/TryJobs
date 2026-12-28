/**
 * Pandapé's text as TryJobs content: titles that do not shout, and a
 * description split at its own headings. Client-safe and pure.
 */
import { MAX_SECTION_TITLE } from "@/features/jobs/config";

import { escapeHtml, isHtmlText } from "../shared";

const SMALL_WORDS = new Set(
  "a à ao aos às as com da das de do dos e em eu há já lá me na nas no nos o os ou para por se só te um uma".split(" "),
);

/** What stays in capitals inside a text written in capitals: initials and Roman numerals. */
const INITIALS = /^(?:[A-Z]{1,2}|[B-DF-HJ-NP-TV-Z]{3,4}|I{3}|VI{1,3}|ADM|EAD|ERP|SAC|UTI)$/;

function plainCapitals(word: string): string {
  return word.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}

/** True for a text with letters and no small ones; the "(a)" of an inclusive title does not count. */
export function isShouting(text: string): boolean {
  const letters = text.replace(/\(\s*[aos]{1,2}\s*\)/gi, "").replace(/[^\p{L}]/gu, "");
  return letters.length > 1 && letters === letters.toUpperCase();
}

function lowerCaps(text: string, capitalize: (index: number) => boolean): string {
  let index = 0;
  return text.replace(/\p{L}+/gu, (word) => {
    const position = index;
    index += 1;
    const lower = word.toLowerCase();
    if (position > 0 && SMALL_WORDS.has(lower)) return lower;
    if (INITIALS.test(plainCapitals(word)) && !SMALL_WORDS.has(lower)) return word;
    return capitalize(position) ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
  });
}

function tidy(text: string): string {
  return text
    .replace(/[\u00a0\u200b\ufeff]/g, " ")
    .replace(/\s*_+\s*/g, " - ")
    .replace(/\s*\(\s*([aos]{1,2})\s*\)\s*/gi, (_match, ending: string) => `(${ending.toLowerCase()}) `)
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—]+|[\s\-–—]+$/g, "");
}

/** "CASHIER - NEW STORE" as "Cashier - New Store"; a title already in mixed case only gets tidied. */
export function readableTitle(text: string | null | undefined): string {
  const clean = tidy(text ?? "");
  return isShouting(clean) ? lowerCaps(clean, () => true) : clean;
}

/** The same for a heading, which reads as a sentence. */
export function readableHeading(text: string | null | undefined): string {
  const clean = tidy(text ?? "").replace(/\s*:$/, "");
  return isShouting(clean) ? lowerCaps(clean, (index) => index === 0) : clean;
}

const BULLET = /^(?:[-–—•·●▪◦‣∙*_\uf0b7]+)\s*/;
/** Emoji Pandapé could not store arrive as question marks at the start of the line. */
const LOST_EMOJI = /^\?+\s*(?=\S)/;
const MAX_HEADING = 90;
/** Headings people write without a colon, in the languages Pandapé is used in. */
const KNOWN_HEADING =
  /^(?:(?:(?:nossos |nuestros |seus |tus )?(?:principa(?:is|les) )?(?:responsabilidades|atribui[cç][oõ]es|atividades|actividades|funciones|requisitos|qualifica[cç][oõ]es|compet[eê]ncias|competencias|habilidades|conhecimentos|conocimientos|diferenciais|benef[ií]cios|desafios)(?: (?:e|y|do|da|del|de la|t[eé]cnic[oa]s|desej\S+)(?: \S+){0,3})?)|quem somos|sobre (?:a empresa|a vaga|n[oó]s))$/i;
const QUESTION_HEADING = /^(?:o que|quem|por que|como|qu[eé]|qui[eé]n|por qu[eé]|c[oó]mo) .{3,60}\?$/i;

type Line = { text: string; bullet: boolean; lostEmoji: boolean; afterBlank: boolean };

function readLines(text: string): Line[] {
  const lines: Line[] = [];
  let blank = false;
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const trimmed = raw.replace(/[\u00a0\u200b\ufeff]/g, " ").replace(/\s+/g, " ").trim();
    const lostEmoji = LOST_EMOJI.test(trimmed);
    const unmarked = trimmed.replace(LOST_EMOJI, "");
    const bullet = BULLET.test(unmarked);
    const content = unmarked.replace(BULLET, "").trim();
    if (!content) {
      blank = true;
      continue;
    }
    lines.push({ text: content, bullet, lostEmoji, afterBlank: blank });
    blank = false;
  }
  return lines;
}

/** Which lines open a section: short, not an item, and followed by what they announce. */
function findHeadings(lines: readonly Line[]): Set<number> {
  const headings = new Set<number>();
  for (const [index, line] of lines.entries()) {
    const next = lines[index + 1];
    if (!next || line.text.length > MAX_HEADING) continue;
    // A question among items is a heading only when no other item follows it.
    if (QUESTION_HEADING.test(line.text) && (!line.bullet || !next.bullet)) headings.add(index);
    if (line.bullet) continue;
    const previous = lines[index - 1];
    if (/:$/.test(line.text) || KNOWN_HEADING.test(line.text)) headings.add(index);
    else if (/\?$/.test(line.text)) {
      if (next.bullet || (next.lostEmoji && !line.lostEmoji)) headings.add(index);
    } else if (isShouting(line.text) && !/[.;,]$/.test(line.text)) {
      // A run of lines in capitals is a list of values, not of headings.
      const inRun = isShouting(next.text) || (previous && isShouting(previous.text) && !headings.has(index - 1));
      if (!inRun) headings.add(index);
    }
  }
  return headings;
}

function list(items: readonly string[]): string {
  return `<ul>${items.map((item) => `<li>${escapeHtml(item.replace(/\s*;$/, ""))}</li>`).join("")}</ul>`;
}

/** Lines as paragraphs and lists. Lines closed by ";" or all in capitals are a list even without bullets. */
function blocks(lines: readonly Line[]): string {
  const html: string[] = [];
  let items: string[] = [];
  const flush = () => {
    if (items.length > 0) html.push(list(items));
    items = [];
  };
  for (const [index, line] of lines.entries()) {
    const previous = lines[index - 1];
    const next = lines[index + 1];
    const listed =
      /;$/.test(line.text) ||
      (previous !== undefined && !line.afterBlank && /;$/.test(previous.text)) ||
      (isShouting(line.text) && [previous, next].some((near) => near !== undefined && isShouting(near.text)));
    if (line.bullet || line.lostEmoji || listed) {
      items.push(line.text);
    } else if (items.length > 0 && !line.afterBlank && /^\p{Ll}/u.test(line.text)) {
      // The rest of an item that was broken into two lines.
      items.push(`${items.pop()} ${line.text}`);
    } else {
      flush();
      html.push(`<p>${escapeHtml(line.text)}</p>`);
    }
  }
  flush();
  return html.join("");
}

export type DescriptionSection = { title: string; body: string };

/**
 * A Pandapé description as an introduction and titled sections. What already
 * is HTML is returned whole, for the server to sanitize.
 */
export function splitDescription(text: string | null | undefined): {
  introduction: string;
  sections: DescriptionSection[];
} {
  const source = (text ?? "").trim();
  if (!source) return { introduction: "", sections: [] };
  if (isHtmlText(source)) return { introduction: source, sections: [] };
  const lines = readLines(source);
  const headings = [...findHeadings(lines)].sort((a, b) => a - b);
  const sections: DescriptionSection[] = [];
  let pending = "";
  for (const [order, start] of headings.entries()) {
    const title = readableHeading(lines[start]!.text);
    const body = blocks(lines.slice(start + 1, headings[order + 1] ?? lines.length));
    if (!body) {
      // Two headings in a row: the first one names the group the second belongs to.
      pending = pending ? `${pending} - ${title}` : title;
      continue;
    }
    const joined = pending ? `${pending} - ${title}` : title;
    const fits = joined.length <= MAX_SECTION_TITLE;
    sections.push({
      title: fits ? joined : title.slice(0, MAX_SECTION_TITLE),
      // A group name that does not fit the title opens the section instead.
      body: fits || !pending ? body : `<p>${escapeHtml(pending)}</p>${body}`,
    });
    pending = "";
  }
  return { introduction: blocks(lines.slice(0, headings[0] ?? lines.length)), sections };
}
