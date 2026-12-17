/**
 * Language helpers shared by the resume parser, the criterion matcher and the
 * skill profiler. Everything here is deterministic.
 */

/**
 * Lowercase, strip accents and unify apostrophes. Length-preserving for
 * composed Latin text, so offsets found in the folded text hold in the source.
 */
export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[\u2018\u2019\u02bc`]/g, "'")
    .toLowerCase();
}

/** Frequent words that only one of the three languages uses (accent-free). */
const LANGUAGE_MARKERS = {
  portuguese: new Set([
    "nao", "com", "em", "um", "uma", "e", "ou", "da", "das", "na", "nas", "nos", "ao", "aos", "pelo", "pela",
    "pelos", "pelas", "mais", "seu", "sua", "foi", "sao", "ate", "atual", "atualmente", "ensino", "vendas",
    "profissional", "profissionais", "responsavel", "atendimento", "desenvolvimento", "vendedor", "cargo",
  ]),
  spanish: new Set([
    "el", "los", "las", "y", "del", "con", "en", "una", "un", "al", "por", "su", "sus", "actual", "actualmente",
    "ventas", "profesional", "desarrollo", "responsable", "atencion",
  ]),
  english: new Set([
    "the", "and", "of", "with", "for", "to", "in", "on", "by", "from", "at", "an", "our", "experience", "skills",
    "education", "present", "work", "managed", "developed",
  ]),
};

/** "formação", "vendas e gestões", "escolaridade": endings neither Spanish nor English has. */
const PORTUGUESE_ENDING = /(?:cao|coes|dades?)$/;

/**
 * Whether a text is mostly Portuguese. It decides how ambiguous words are read:
 * "no" is a negation in English and Spanish but "in the" in Portuguese, and "BA"
 * is a degree in English but a state in Brazil.
 */
export function isPortugueseText(text: string): boolean {
  const words = foldText(text)
    // E-mail and web addresses would count "com" and "e" as Portuguese.
    .replace(/\S*(?:@|:\/\/|www\.)\S*|\S+\.(?:com|net|org|br)\b\S*/g, " ")
    .replace(/\be-?mails?\b/g, " ")
    .match(/\p{L}+/gu);
  if (!words) return false;
  let portuguese = 0;
  let spanish = 0;
  let english = 0;
  for (const word of words) {
    if (LANGUAGE_MARKERS.portuguese.has(word) || PORTUGUESE_ENDING.test(word)) portuguese++;
    if (LANGUAGE_MARKERS.spanish.has(word)) spanish++;
    if (LANGUAGE_MARKERS.english.has(word)) english++;
  }
  return portuguese >= 3 && portuguese > spanish && portuguese > english;
}

const NEGATION = /\b(?:not|never|without|nunca|except|excluding|lacking|lack|sin)\b/;
const PORTUGUESE_NEGATION =
  /\bnao\b(?!\s+(?:so|somente|apenas)\b)|\b(?:nenhuma?|exceto)\b|\bsem\s+(?:(?:qualquer|nenhuma?|muita)\s+)?(?:experiencia|conhecimentos?|dominio|vivencia|nocao|nocoes|contato|uso|pratica)\b|\bsem\s+$/;

/**
 * Whether the text right before a term negates it ("no Java development", "sin
 * experiencia en X", "não tenho experiência com Excel"). `before` is folded text.
 * In a Portuguese document "no" means "in the" ("atuei no Excel") and is ignored.
 */
export function hasNegationCue(before: string, portugueseDocument: boolean): boolean {
  if (NEGATION.test(before)) return true;
  if (!portugueseDocument && /\bno\b/.test(before)) return true;
  // Only the clause the term belongs to: "Não fumante. Excel avançado" negates nothing.
  const clause = before.slice(before.search(/[^.;!?]*$/));
  return PORTUGUESE_NEGATION.test(clause);
}

const SEARCH_MARKETING_CONTEXT =
  /\b(?:seo|ads|adwords|marketing|search|google|bing|ppc|cpc|campaigns?|campanas?|campanhas?|links patrocinados)\b/;

/**
 * Whether "SEM" in a text is search engine marketing. In Portuguese "sem" means
 * "without", so a lowercase "sem", or one inside an all-capitals sentence, only
 * counts next to other marketing words or as an item of a list.
 */
export function mentionsSearchMarketing(text: string): boolean {
  const word = /(?<![\p{L}\p{N}])sem(?![\p{L}\p{N}])/iu.exec(text);
  if (!word) return false;
  const allCapitals = text === text.toUpperCase() && text.trim().length > word[0].length;
  if (!allCapitals && /(?<![\p{L}\p{N}])SEM(?![\p{L}\p{N}])/u.test(text)) return true;
  if (/(?:^|[,;/|&(•]\s*)SEM\s*(?:$|[,;/|&)])/.test(text.trim())) return true;
  return SEARCH_MARKETING_CONTEXT.test(foldText(text));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Matches a folded term as a whole word, honoring technical symbols (C++, C#) and skipping "R$". */
export function wholeTermPattern(foldedTerm: string, flags = "u"): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}+#])${escapeRegExp(foldedTerm)}(?![\\p{L}\\p{N}+#$])`, flags);
}

/** How far before a term a negation still applies to it. */
const NEGATION_WINDOW = 30;

export interface TermReader {
  portuguese: boolean;
  /** Whether the text names the term as a whole word, with or without its accents. */
  mentions(text: string, term: string): boolean;
  /** Whether the text names the term only to deny it ("no Java", "não domino Excel"). */
  negates(text: string, term: string): boolean;
}

/** Reads terms in one candidate's texts, with ambiguous words resolved by the document's language. */
export function createTermReader(documentText: string): TermReader {
  const portuguese = isPortugueseText(documentText);
  const foldedTexts = new Map<string, string>();
  const patterns = new Map<string, RegExp>();
  const folded = (text: string): string => {
    let value = foldedTexts.get(text);
    if (value === undefined) {
      value = foldText(text);
      foldedTexts.set(text, value);
    }
    return value;
  };
  const patternFor = (term: string): RegExp => {
    let pattern = patterns.get(term);
    if (!pattern) {
      pattern = wholeTermPattern(term, "gu");
      patterns.set(term, pattern);
    }
    pattern.lastIndex = 0;
    return pattern;
  };
  return {
    portuguese,
    mentions(text, term) {
      const wanted = folded(term).trim();
      if (!wanted) return false;
      if (wanted === "sem") return mentionsSearchMarketing(text);
      // "GO" is also the state of Goiás ("Goiânia/GO").
      if (portuguese && wanted === "go") return /(?<![\p{L}\p{N}+#])Go(?![\p{L}\p{N}+#])/u.test(text);
      return patternFor(wanted).test(folded(text));
    },
    negates(text, term) {
      const wanted = folded(term).trim();
      if (!wanted) return false;
      const source = folded(text);
      for (const match of source.matchAll(patternFor(wanted))) {
        const before = source.slice(Math.max(0, match.index - NEGATION_WINDOW), match.index);
        if (hasNegationCue(before, portuguese)) return true;
      }
      return false;
    },
  };
}
