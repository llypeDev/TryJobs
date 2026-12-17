/**
 * Brazilian Portuguese resume vocabulary for the deterministic fact parser:
 * section headings, education levels, dates and the ways a job is written.
 *
 * The parser uses this only when the document is in Portuguese, so English and
 * Spanish resumes are read exactly as before. All patterns run on folded text
 * (lowercase, accent-free) because candidates often leave accents out.
 */

import { foldText } from "./language";

export type PortugueseSection =
  | "header"
  | "experience"
  | "education"
  | "skills"
  | "summary"
  | "certifications"
  | "languages";

/** Headings are matched on the whole line: "Experiência em vendas" is content, not a heading. */
const SECTION_HEADINGS: Array<[PortugueseSection, RegExp]> = [
  ["header", /^(?:curriculo|curriculum(?: vitae)?|cv|dados pessoais|informacoes pessoais|contatos?|dados (?:de|para) contato)$/],
  [
    "certifications",
    /^(?:certificac(?:ao|oes)|certificados?|licencas?|treinamentos?|capacitac(?:ao|oes)|aperfeicoamento|cursos?(?: (?:complementares|extracurriculares|livres|profissionalizantes|adicionais|realizados|extras|de (?:aperfeicoamento|extensao|qualificacao|capacitacao)))?|(?:formacao|qualificac(?:ao|oes)|educacao) (?:complementar(?:es)?|continuada|extracurricular))(?: (?:e|&) .{3,30})?$/,
  ],
  [
    "experience",
    /^(?:(?:principais )?experiencias?(?: (?:profissiona(?:l|is)|de trabalho|anterior(?:es)?|recentes?|no mercado))?|historico (?:profissional|de trabalho|de carreira)|trajetoria(?: (?:profissional|de carreira))?|atuacao profissional|vivencias? profissiona(?:l|is)|carreira(?: profissional)?|ultim[oa]s (?:empregos?|experiencias?(?: profissionais)?|empresas)|empregos anteriores|dados profissionais)(?: (?:e|&) .{3,30})?$/,
  ],
  [
    "education",
    /^(?:formacao(?: (?:academica|escolar|educacional|tecnica|profissional))?|escolaridade|grau de (?:escolaridade|instrucao)|educacao|instrucao|historico (?:escolar|academico)|estudos|dados academicos|nivel de escolaridade)(?: (?:e|&) .{3,30})?$/,
  ],
  [
    "skills",
    /^(?:(?:principais |outr[ao]s )?(?:competencias|habilidades|conhecimentos|qualificacoes|aptidoes|ferramentas|softwares|tecnologias)(?: (?:tecnic[ao]s|profissionais|pessoais|comportamentais|especific[ao]s|gerais|(?:em|de) informatica))?|informatica|conhecimentos? (?:em|de) informatica|resumo (?:de|das) qualificacoes|hard skills|soft skills|informacoes (?:adicionais|complementares)|outras informacoes)(?: (?:e|&) .{3,30})?$/,
  ],
  ["languages", /^(?:idiomas?|linguas?(?: estrangeiras)?)(?: (?:e|&) .{3,30})?$/],
  [
    "summary",
    /^(?:resumo(?: (?:profissional|de carreira|executivo|pessoal))?|objetivos?(?: (?:profissiona(?:l|is)|de carreira))?|perfil(?: (?:profissional|pessoal))?|sobre(?: mim)?|quem sou(?: eu)?|apresentacao(?: pessoal)?|sintese(?: profissional)?|carta de apresentacao|areas? de interesse|cargo (?:pretendido|desejado)|pretensao salarial|disponibilidade|referencias(?: (?:pessoais|profissionais))?|hobbies|interesses|atividades (?:extracurriculares|complementares)|trabalho voluntario|voluntariado)$/,
  ],
];

function headingText(line: string): string {
  return foldText(line)
    .replace(/^[^\p{L}]+/u, "")
    .replace(/[\s:\-_.]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectPortugueseSection(line: string): PortugueseSection | null {
  const text = headingText(line);
  if (!text || text.length > 60) return null;
  for (const [section, pattern] of SECTION_HEADINGS) {
    if (pattern.test(text)) return section;
  }
  return null;
}

/** "Ferramentas: SAP, Excel" under a job lists what was used there; it does not start a section. */
const JOB_TOOLS = /^(?:principais )?(?:ferramentas|tecnologias|softwares|conhecimentos|competencias)\b/;

/** "Escolaridade: Ensino médio completo": a heading and its content on one line. */
export function splitInlineHeading(
  line: string,
): { section: PortugueseSection; content: string; describesJob: boolean } | null {
  const colon = line.indexOf(":");
  if (colon < 3) return null;
  const content = line.slice(colon + 1).trim();
  if (!content) return null;
  const heading = line.slice(0, colon);
  const section = detectPortugueseSection(heading);
  if (!section || section === "header") return null;
  return { section, content, describesJob: JOB_TOOLS.test(headingText(heading)) };
}

/** Words that open a line inside a job and look like a heading: "Ferramentas utilizadas:", "Experiencia com vendas". */
const NOT_A_HEADING =
  /^(?:(?:tecnologias|ferramentas|conhecimentos) (?:utilizad|usad|aplicad|adquirid)[oa]s|experiencias? (?:com|em|na|no|nas|nos|de)\b)/;

/** Whether an English or Spanish heading pattern may claim this line of a Portuguese resume. */
export function mayBeForeignHeading(line: string): boolean {
  const text = headingText(line);
  return !NOT_A_HEADING.test(text) && text.split(" ").length <= 3 && !/:\s*\S/.test(line);
}

// ---------------------------------------------------------------------------
// Education
// ---------------------------------------------------------------------------

export type EducationLevel = "secondary" | "vocational" | "bachelor" | "master" | "doctorate" | "unknown";

const LEVEL_BY_RANK: Record<number, EducationLevel> = {
  0: "unknown",
  1: "secondary",
  2: "vocational",
  3: "bachelor",
  4: "master",
  5: "doctorate",
};

const DOCTORATE = /\b(?:doutorad[oa]|doutorand[oa]|pos-? ?doutorado|doutora? em|ph\.? ?d)\b/;
const MASTER =
  /\b(?:mestrad[oa]|mestrand[oa]|mestr[ea] em|mba|m\.b\.a|pos[- ]?graduac(?:ao|oes)|pos[- ]?graduad[oa]|especializacao|especializando|lato sensu|stricto sensu)\b/;
const BACHELOR =
  /\b(?:bacharel(?:ado|a)?|bacharelando|graduac(?:ao|oes)|graduad[oa] em|graduand[oa]|licenciatura|licenciando|tecnolog[oa]|(?:ensino|nivel|curso|formacao|educacao) superior|superior (?:completo|incompleto|cursando|em|de tecnologia)|3\s?[oº°]? ?grau|terceiro grau)\b|^(?:superior\b|tecnologia em\b)/;
const ENGINEERING = /\bengenhari[ae]\b|^engenheir[oa]\b/;
const VOCATIONAL =
  /\b(?:(?:curso|ensino|nivel|medio|formacao) tecnic[oa]|tecnic[oa] (?:em|de|integrado|profissional|subsequente)|tecnic[oa] (?:completo|incompleto)|profissionalizante)\b|^tecnic[oa]\b/;
const SECONDARY =
  /\b(?:ensino medio|nivel medio|medio completo|segundo grau|2\s?[oº°]? ?grau|colegial|supletivo|encceja|eja)\b/;
const PRIMARY = /\b(?:ensino fundamental|nivel fundamental|fundamental (?:completo|incompleto)|primeiro grau|1\s?[oº°]? ?grau)\b/;

const INCOMPLETE =
  /\b(?:incomplet[oa]|cursando|em andamento|em curso(?! (?:de|superior|tecnico|livre)\b)|em conclusao|concluindo|trancad[oa]|interrompid[oa]|nao (?:concluid[oa]|finalizad[oa])|previsao|conclusao prevista|(?:bacharel|gradu|mestr|doutor|especializ|licenci)and[oa])\b|\b\d{1,2}\s?[oº°ªa]\s*(?:semestre|periodo|fase|modulo)\b/;

/** What finishing the previous level proves about someone still studying: a graduate student holds a degree. */
const RANK_WHILE_STUDYING: Record<number, number> = { 5: 3, 4: 3, 3: 1, 2: 0, 1: 0 };

export function isIncompleteEducation(text: string): boolean {
  return INCOMPLETE.test(foldText(text));
}

/** A line that only says how the previous course stands: "Status: em andamento", "Incompleto". */
export function isEducationStatusLine(text: string): boolean {
  const folded = foldText(text).replace(/^(?:situacao|status)\s*:?\s*/, "").replace(/[()\s.]+$/g, "").replace(/^[(\s]+/, "");
  return /^(?:(?:curso )?(?:incompleto|trancado|interrompido|em andamento)|cursando|nao concluido|matricula trancada)$/.test(folded);
}

/** "BA" and "MA" are Bahia and Maranhão in a Brazilian address, not degrees. */
export function withoutStateCodes(text: string): string {
  return text.replace(/(?<![\p{L}.])(?:BA|MA)(?![\p{L}.])/gu, " ");
}

/**
 * Highest education level named in a Portuguese text, or null when it names
 * none. An unfinished course counts as the level it requires, never as itself.
 */
export function classifyPortugueseEducation(
  text: string,
  options: { inProgress?: boolean } = {},
): { level: EducationLevel; rank: number } | null {
  const folded = foldText(withoutStateCodes(text));
  let rank: number;
  if (DOCTORATE.test(folded)) rank = 5;
  else if (MASTER.test(folded)) rank = 4;
  else if (BACHELOR.test(folded)) rank = 3;
  else if (VOCATIONAL.test(folded)) rank = 2;
  else if (ENGINEERING.test(folded)) rank = 3;
  // "Magistério" is a secondary-level teaching course; Spanish "Magisterio" is a degree.
  else if (SECONDARY.test(folded) || /magistério/i.test(text.normalize("NFC"))) rank = 1;
  else if (PRIMARY.test(folded)) rank = 0;
  else return null;
  if (options.inProgress || INCOMPLETE.test(folded)) rank = RANK_WHILE_STUDYING[rank] ?? 0;
  return { level: LEVEL_BY_RANK[rank]!, rank };
}

/** Level for a course already classified by the language-neutral degree patterns. */
export function rankWhileStudying(rank: number): { level: EducationLevel; rank: number } {
  const lowered = RANK_WHILE_STUDYING[rank] ?? 0;
  return { level: LEVEL_BY_RANK[lowered]!, rank: lowered };
}

const OPTIONAL_CLAUSE = /desejave|diferencia|sera um plus|preferencia/;

/**
 * Lowest education level a job asks for in Portuguese, or null when the text
 * names none. Alternatives ("técnico ou superior") accept the lower one, and
 * what is only desirable is not a requirement.
 */
export function portugueseEducationRequirement(text: string): number | null {
  const ranks: number[] = [];
  for (const clause of text.split(/\s+ou\s+|[;,.()/|]/i)) {
    if (OPTIONAL_CLAUSE.test(foldText(clause))) continue;
    const found = classifyPortugueseEducation(clause);
    if (found && found.rank > 0) ranks.push(found.rank);
    else if (!found && ranks.length > 0 && isIncompleteEducation(clause)) {
      // "Superior completo ou cursando"
      ranks.push(rankWhileStudying(ranks[ranks.length - 1]!).rank);
    }
  }
  const accepted = ranks.filter((rank) => rank > 0);
  return accepted.length > 0 ? Math.min(...accepted) : null;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

function fourDigitYear(short: string): string {
  return `${Number(short) > 40 ? "19" : "20"}${short}`;
}

const MONTH_PREFIX = "jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez";
const MONTH_NUMBER = "0?[1-9]|1[0-2]";
const SHORT_RANGE_SEPARATOR = "\\s*(?:-|\\u2013|\\u2014|\\bao?\\b|\\bat[eé]|à)\\s*";
const END_LABEL = "(?:data\\s+d[eao]\\s+)?(?:sa[ií]da|demiss[aã]o|desligamento|t[eé]rmino|fim)";

/**
 * Rewrites the short dates Brazilian resumes use into the form the date parser
 * reads: "jan/18" to "jan/2018", "03/18 a 05/21" to "03/2018 a 05/2021", and
 * "Admissão: 03/2018 - Saída: 05/2021" to a range.
 */
export function expandPortugueseDates(line: string): string {
  return line
    .replace(/\b(\d{1,2}\/\d{1,2}\/)(\d{2})(?![\d/])/g, (_, date: string, year: string) => date + fourDigitYear(year))
    .replace(
      new RegExp(`\\b((?:${MONTH_PREFIX})[a-zç]*)\\.?\\s?[/-]\\s?(\\d{2})(?![\\d/])`, "gi"),
      (_, month: string, year: string) => `${month}/${fourDigitYear(year)}`,
    )
    .replace(
      new RegExp(`(?<![\\d/])(${MONTH_NUMBER})/(\\d{2})(${SHORT_RANGE_SEPARATOR})(${MONTH_NUMBER})/(\\d{2})(?![\\d/])`, "gi"),
      (_, m1: string, y1: string, separator: string, m2: string, y2: string) =>
        `${m1}/${fourDigitYear(y1)}${separator}${m2}/${fourDigitYear(y2)}`,
    )
    .replace(
      new RegExp(`(?<![\\d/])(${MONTH_NUMBER})/(\\d{2})(${SHORT_RANGE_SEPARATOR})(?=(?:o\\s+)?(?:atual|hoje|presente|momento|dias\\s+atuais))`, "gi"),
      (_, month: string, year: string, separator: string) => `${month}/${fourDigitYear(year)}${separator}`,
    )
    .replace(
      new RegExp(`((?:19|20)\\d{2})\\s*[-|,;/]?\\s*${END_LABEL}\\s*(?::|em)?\\s*(?=\\d|atual|(?:${MONTH_PREFIX}))`, "gi"),
      "$1 a ",
    );
}

/** "3 anos e 2 meses", "8 meses": a duration written without dates, in months. */
export function parsePortugueseDuration(text: string): number | null {
  const match = /^(?:(\d{1,2})\s*anos?)?\s*(?:,|e)?\s*(?:(\d{1,2})\s*mes(?:es)?)?$/.exec(
    foldText(text).replace(/[().]/g, " ").replace(/\s+/g, " ").trim(),
  );
  if (!match || (!match[1] && !match[2])) return null;
  return Number(match[1] ?? 0) * 12 + Number(match[2] ?? 0);
}

const DURATION_TEXT = /[(\[]?\s*\b\d{1,2}\s*(?:anos?|mes(?:es)?|years?|yrs?|months?|mos?)(?:\s*(?:,|e|and)?\s*\d{1,2}\s*(?:mes(?:es)?|months?|mos?))?\b\s*[)\]]?/gi;

/** "2018-2022 - Bacharelado em Enfermagem": the course without the dates before it. */
export function withoutLeadingDate(line: string): string {
  return line.replace(
    /^(?:de\s+)?(?:\d{1,2}\/)?(?:19|20)\d{2}(?:\s*(?:-|–|—|a|at[eé])\s*(?:(?:\d{1,2}\/)?(?:19|20)\d{2}|atual\p{L}*|hoje|presente|o momento))?\s*[-–—:|]\s*/iu,
    "",
  );
}

/** A role line without its date, its duration and the words that introduce them. */
export function withoutDateText(line: string, dateText: string): string {
  return line
    .replace(dateText, " - ")
    .replace(/mês/gi, "mes")
    .replace(DURATION_TEXT, " ")
    .replace(/\b(?:per[ií]odo|data|dura[cç][aã]o|admiss[aã]o|in[ií]cio|entrada)\s*:/gi, " ")
    .replace(/[(\[]\s*(?:-\s*)*[)\]]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^(?:[\s\-|,:;()•·]|\bde\b|\b\d{1,2}\s?[oº°]?\s+de\b)+/i, "")
    .replace(/(?:[\s\-|,:;(•·]|\bde\b)+$/i, "")
    .trim();
}

// ---------------------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------------------

/** Up to two words may come first ("Jovem Aprendiz", "Full Stack Developer"), but not a preposition ("apoio ao gerente"). */
const TITLE_LEAD = "(?:(?!(?:aos?|d[aeo]s?|com|para|e|em|n[ao]s?|[ao]s?)\\b)\\p{L}+[\\s/-]+){0,2}?";
const JOB_TITLE_WORD = new RegExp(
  `^${TITLE_LEAD}(?:` +
    "vendedora?|auxiliar|ajudante|assistente|analista|(?:sub)?gerente|coordenadora?|supervisora?|operadora?|" +
    "caixa(?! economica)|estoquista|repositora?|atendente|estagiari[oa]|aprendiz|engenheir[oa]|desenvolvedora?|" +
    "programadora?|motorista|entregador|motoboy|consultora?|diretora?|lider|encarregad[oa]|recepcionista|promotora?|" +
    "balconista|secretari[oa]|professora?|enfermeir[oa]|contadora?|advogad[oa]|arquitet[oa]|designer|cozinheir[oa]|" +
    "garcom|garconete|vigilante|porteiro|pedreiro|eletricista|mecanico|soldador|montadora?|conferente|almoxarife|" +
    "compradora?|representante|executiv[oa]|especialista|instrutora?|monitora?|cientista|faxineir[oa]|zeladora?|" +
    "servente|inspetora?|gestora?|chefe|trainee|psicolog[oa]|farmaceutic[oa]|nutricionista|cabeleireir[oa]|" +
    "confeiteir[oa]|padeir[oa]|acougueir[oa]|jardineiro|pintor|carpinteiro|marceneiro|serralheiro|torneiro|" +
    "costureir[oa]|cuidadora?|operari[oa]|empacotadora?|recrutadora?|pesquisadora?|" +
    "developer|engineer|analyst|manager|product owner|scrum master|tech lead|head of|intern" +
    ")\\b|^(?:tecnic[oa]|fiscal|estagio|administradora?|autonom[oa])\\b",
  "u",
);

/** Whether a short text reads as a job title rather than an employer or a task. */
export function looksLikeJobTitle(text: string): boolean {
  return text.length <= 70 && JOB_TITLE_WORD.test(foldText(text).replace(/\((?:a|o|as|os)\)/g, "").trim());
}

const COMPANY_WORD =
  /\b(?:ltda|s\/a|s\.a\.?|eireli|lojas?|supermercados?|mercado|grupo|industrias?|comercio|banco|hospital|clinica|escola|colegio|universidade|prefeitura|construtora|transportes|distribuidora|magazine|rede|cia|farmacias?|restaurante|posto|cooperativa|associacao|instituto)\b/;

export function looksLikeCompany(text: string): boolean {
  return text.length <= 70 && COMPANY_WORD.test(foldText(text)) && !looksLikeJobTitle(text);
}

/** A line that can name an employer or a title: short, capitalized, not a sentence. */
export function looksLikeNameLine(text: string): boolean {
  const trimmed = text.trim();
  return (
    trimmed.length >= 2 &&
    trimmed.length <= 70 &&
    trimmed.split(/\s+/).length <= 9 &&
    /^[\p{Lu}\p{N}]/u.test(trimmed) &&
    !/[.;:]$/.test(trimmed.replace(/\b(?:ltda|s\.a|cia)\.$/i, ""))
  );
}

/** Splits a role line into its title and employer, whichever order they come in. */
export function splitPortugueseRole(
  text: string,
  hasDate: boolean,
): { title: string; company: string | null } | null {
  const parts = text
    .split(/\s+-+\s+|\s*\|\s*|\s*[•·]\s*|\s+@\s+/)
    .map((part) => part.replace(/^[\s,;:-]+|[\s,;:-]+$/g, ""))
    .filter((part) => part.length >= 2);
  if (parts.length === 0) return null;

  if (parts.length >= 2) {
    const [first, second] = parts as [string, string];
    const secondIsTitle = looksLikeJobTitle(second) && !looksLikeJobTitle(first);
    if (!hasDate) {
      // Without a date, a dash may just join two tasks.
      const named = looksLikeNameLine(first) && looksLikeNameLine(second) && text.length <= 90;
      if (!named || !(secondIsTitle || looksLikeJobTitle(first) || looksLikeCompany(first) || looksLikeCompany(second))) {
        return null;
      }
    }
    return secondIsTitle ? { title: second, company: first } : { title: first, company: second };
  }

  const only = parts[0]!;
  const preposition = /^(.{3,50}?)\s+(?:na|no|em|at)\s+(?=[\p{Lu}\p{N}])(.{2,60})$/u.exec(only);
  if (preposition && looksLikeJobTitle(preposition[1]!) && looksLikeNameLine(only)) {
    return { title: preposition[1]!.trim(), company: preposition[2]!.trim() };
  }
  const comma = /^([^,]{3,50}),\s*(.{2,60})$/.exec(only);
  if (comma && (hasDate || looksLikeNameLine(only)) && (looksLikeJobTitle(comma[1]!) || looksLikeCompany(comma[1]!))) {
    const firstIsTitle = looksLikeJobTitle(comma[1]!);
    const other = comma[2]!.trim();
    if (firstIsTitle && (hasDate || looksLikeCompany(other))) return { title: comma[1]!.trim(), company: other };
    if (!firstIsTitle && looksLikeJobTitle(other)) return { title: other, company: comma[1]!.trim() };
  }
  return hasDate ? { title: only, company: null } : null;
}

export type RoleLabel = "company" | "title" | "period" | "start" | "end" | "duration" | "tasks" | "ignore";

const ROLE_LABELS: Array<[RoleLabel, RegExp]> = [
  ["company", /^(?:nome da )?(?:empresa|empregador|instituicao|organizacao)$/],
  ["title", /^(?:(?:ultimo )?cargo|funcao|cargo ?(?:\/|e|-) ?funcao|ocupacao|posicao)(?: (?:exercid[oa]|ocupad[oa]))?$/],
  ["period", /^(?:periodo(?: (?:trabalhado|de trabalho))?|datas?)$/],
  ["start", /^(?:data (?:de |da )?)?(?:inicio|admissao|entrada)$/],
  ["end", /^(?:data (?:de |da )?)?(?:termino|fim|saida|demissao|desligamento)$/],
  ["duration", /^(?:tempo(?: de (?:servico|casa|empresa|experiencia))?|duracao)$/],
  [
    "tasks",
    /^(?:(?:principais|minhas) )?(?:atividades|atribuicoes|responsabilidades|funcoes|tarefas|realizacoes|resultados|descricao)(?: (?:exercidas|desenvolvidas|realizadas|desempenhadas|principais|das? (?:atividades|funcoes|funcao|cargo)|do cargo))?$/,
  ],
  ["ignore", /^(?:segmento|ramo|local|localidade|cidade|motivo (?:da|de) saida|telefone|contato|site|superior imediato|salario|porte|tipo de contrato|regime)$/],
];

/** Labelled job fields on one line: "Empresa: X", "Cargo: Y | Período: Z". Null when the line has none. */
export function parseRoleLabels(line: string): Array<{ label: RoleLabel; value: string }> | null {
  const text = line.replace(/^[\s•\-*·]+/, "");
  const fields: Array<{ label: RoleLabel; value: string }> = [];
  // A new label only starts after a separator, so "Atividades: caixa, data: hora" stays whole.
  for (const segment of text.split(/\s*[|;]\s*|\s+-\s+(?=[\p{L}/ ]{3,30}:)|\s{2,}(?=[\p{L}/ ]{3,30}:)/u)) {
    const colon = segment.indexOf(":");
    const name = colon < 0 ? "" : foldText(segment.slice(0, colon)).replace(/\s+/g, " ").trim();
    const label = name ? ROLE_LABELS.find(([, pattern]) => pattern.test(name))?.[0] : undefined;
    if (label) fields.push({ label, value: segment.slice(colon + 1).trim() });
    else if (fields.length > 0) {
      const last = fields[fields.length - 1]!;
      last.value = `${last.value} ${segment}`.trim();
    } else return null;
  }
  return fields.length > 0 ? fields : null;
}

const PERSONAL_LABEL =
  /^(?:idade|nascimento|data de nascimento|estado civil|nacionalidade|naturalidade|endereco|bairro|cidade|cep|telefones?|celular|whatsapp|fone|contato|e-?mail|cpf|rg|cnh|filhos|sexo|linkedin|brasileir[oa])\b/;

/** Personal data lines at the top of the resume, which are neither a name nor a headline. */
export function isPersonalDataLine(line: string): boolean {
  return PERSONAL_LABEL.test(foldText(line).trim());
}

export function labelledName(line: string): string | null {
  return /^\s*nome(?:\s+completo)?\s*:\s*(.{3,60})$/i.exec(line)?.[1]?.trim() ?? null;
}

const TENURE_AFTER =
  /(\d{1,2})\s*\+?\s*(anos?|mes(?:es)?)\s*(?:completos\s*)?(?:(?:de|com)\s+)?(?:experiencia|atuacao|vivencia|pratica)\b/g;
const TENURE_BEFORE =
  /(?:experiencia|atuacao|vivencia)([^.;]{0,50}?)\b(\d{1,2})\s*\+?\s*(anos?|mes(?:es)?)\b/g;

/**
 * Months of experience stated in a Portuguese text ("3 anos de experiência",
 * "experiência mínima de 6 meses"), or null. An age ("maior de 18 anos") or a
 * company's history ("57 anos de mercado") is not experience.
 */
export function portugueseTenureMonths(text: string): number | null {
  const folded = foldText(text);
  const months = (amount: string, unit: string) => Number(amount) * (unit.startsWith("ano") ? 12 : 1);
  for (const match of folded.matchAll(TENURE_AFTER)) {
    const total = months(match[1]!, match[2]!);
    if (total > 0) return total;
  }
  for (const match of folded.matchAll(TENURE_BEFORE)) {
    if (/\b(?:idade|maior(?:es)?|acima)\b/.test(match[1]!)) continue;
    // A probation period, not a requirement.
    if (/\b(?:periodo|contrato|prazo) de $/.test(folded.slice(0, match.index))) continue;
    const total = months(match[2]!, match[3]!);
    if (total > 0) return total;
  }
  return null;
}
