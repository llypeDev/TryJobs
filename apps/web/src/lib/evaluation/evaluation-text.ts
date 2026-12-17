/**
 * Every sentence the rules engine writes about a candidate, in one place.
 *
 * The engine stores these sentences in English: the API, the MCP tools and the
 * data export return them, and stored evaluations must stay reproducible. The
 * app shows them in the reader's language by recognizing the sentence and
 * rendering the message of the same name (`features.evaluationText.*`), which
 * also covers evaluations saved before the translation existed.
 *
 * To change a sentence, keep the old wording recognizable (add it to
 * `EARLIER_WORDING`) and update the message catalogs.
 */

/**
 * Order matters when recognizing a sentence: the first template that matches
 * wins, so the more specific ones come first.
 */
const TEMPLATES = {
  // Evidence
  heldRole: "Held role: {title}",
  declaredSkillDuration: 'Declared in Skills section: "{skill}" with an explicit {years}-year duration claim.',
  declaredSkillShort: 'Declared in Skills section: "{skill}" (requires {required}+ yrs of verified experience).',
  declaredSkill: 'Declared in Skills section: "{skill}"',
  profileSkill: 'Candidate profile skill: "{skill}"',
  applicationAnswer: 'Application response to "{question}": "{answer}"',
  semanticMatch: '{evidence} — semantically aligned with "{target}" (model {model}).',
  experienceMet:
    "{years} years of experience verified across {count} positions (meets {required}+ yrs requirement): {roles}.",
  experienceShort: "{years} years of experience found across {count} roles ({required}+ yrs required): {roles}.",
  educationMet: "Education detected: {education} (meets requirement).",
  educationBelow: "Education detected: {education} (below required level).",
  educationDetected: "Education detected: {education}.",
  educationUnrecognized: "Education line detected but degree level is unrecognized: {education}.",
  titleMatch: '{company} ({title}) — occupation matches target "{target}".',
  titleFamily: '{company} ({title}) — same occupation family as "{target}" (partial alignment).',
  titleRelated: '{company} ({title}) — related but not equivalent to "{target}" (§8.4).',
  skillYearsMet:
    "{years} years of {skill} experience verified across {count} role(s) ({companies}) (meets {required}+ yrs requirement).",
  skillYearsAtLeast:
    "At least {years} years of {skill} evidence is established across {count} role(s) ({companies}) (meets {required}+ yrs requirement).",
  skillYearsShort:
    "{years} years of {skill} evidence verified across {count} role(s) ({companies}) ({required}+ yrs required).",
  skillYearsPossible:
    "Evidence appears in roles spanning up to {years} years of {skill} ({companies}), but continuous skill duration is not established ({required}+ yrs required).",

  // Why a criterion is not met
  semanticOnlyRelated: "Semantically related but not equivalent — review recommended.",
  excludedSkillFound: 'Excluded skill "{skill}" was found in the candidate\'s evidence.',
  noTimeline: "No work experience timeline could be determined from the resume.",
  experienceMissing: "{required}+ years required, but only {years} years verified.",
  noEducation: "No formal education history detected in the resume.",
  educationLevelUnknown: "Education was found but the degree level could not be determined.",
  educationTooLow: "Highest detected education does not meet required degree rank.",
  targetTitleUnknown: 'Target title "{title}" could not be normalized to a known occupation.',
  noTitleMatch: 'No work history aligns with the target occupation "{target}".',
  titlePartial: 'Title aligns only partially with target occupation "{target}".',
  skillYearsUnproven:
    "{required}+ years of {skill} may be covered by the role window, but continuous duration is not established; review the source evidence.",
  skillYearsMissing:
    "{required}+ years of {skill} required, but the documented evidence window reaches at most {years} years.",
  skillOnlyDeclared:
    "{required}+ years of {skill} required, but only declared as a skill without verified work tenure.",
  relatedSkillInWork: 'Found related skill evidence ("{related}") but not an equivalent match for {skill}.',
  relatedSkillDeclared: 'Found related skill "{related}" but not an equivalent match for {skill}.',
  skillNotFound: "No explicit evidence found for {skill} in work experience or skills.",
  requirementNotMet: "Did not meet stated requirement.",
  notMentioned: "No mention in resume.",
  noEvidenceReturned: "No evidence returned by the evaluation engine.",

  // Strengths, gaps and summary
  experienceStrength: "Experience: {years} years of verified background across {count} roles ({companies}).",
  unverified: "Unverified — {reason}",
  summaryNeedsReview:
    "Automatic evaluation verified {verified}/{total} criteria ({coverage}% coverage). Human review is recommended because some required information is unverified or incomplete.",
  summaryConfident:
    "Automatic evaluation verified {verified}/{total} criteria with high confidence ({coverage}% coverage, {confidence}% confidence).",

  // Matches almost anything shaped like `Company (Title): "text"`, so it stays last.
  roleEvidence: '{company} ({title}): "{evidence}"',
} as const;

export type EvaluationTextKey = keyof typeof TEMPLATES;
export const EVALUATION_TEXT_KEYS = Object.keys(TEMPLATES) as EvaluationTextKey[];

type TextValues = Record<string, string | number>;

/** Values the messages format as numbers; the rest is text from the resume or the job. */
const NUMERIC_VALUES = new Set(["years", "required", "count", "verified", "total", "coverage", "confidence"]);

const PLACEHOLDER = /\{(\w+)\}/g;

/** The English sentence the engine stores. */
export function evaluationText(key: EvaluationTextKey, values: TextValues = {}): string {
  return TEMPLATES[key].replace(PLACEHOLDER, (_, name: string) => String(values[name] ?? ""));
}

/** Employer shown when a resume line gives a title but no company. */
export const UNKNOWN_COMPANY = "Experience";

/** "Acme (3 yrs), Globex": the employers listed in an experience sentence. */
export function roleYearsText(company: string, months: number | null): string {
  return months ? `${company} (${Math.round(months / 12)} yrs)` : company;
}

const PATTERNS = EVALUATION_TEXT_KEYS.map((key) => {
  const source = TEMPLATES[key]
    .split(/(\{\w+\})/)
    .map((part) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1];
      if (!name) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return NUMERIC_VALUES.has(name) ? `(?<${name}>\\d+(?:\\.\\d+)?)` : `(?<${name}>.*?)`;
    })
    .join("");
  return { key, pattern: new RegExp(`^${source}$`, "s") };
});

/** The template and values behind a stored sentence, or null when the engine did not write it. */
export function parseEvaluationText(text: string): { key: EvaluationTextKey; values: TextValues } | null {
  for (const { key, pattern } of PATTERNS) {
    const match = pattern.exec(text);
    if (!match) continue;
    const values: TextValues = {};
    for (const [name, value] of Object.entries(match.groups ?? {})) {
      values[name] = NUMERIC_VALUES.has(name) ? Number(value) : value;
    }
    return { key, values };
  }
  return null;
}

export type EvaluationTranslator = (key: string, values?: TextValues) => string;

/** A criterion the engine creates itself ("Experience", "Education"); any other label was typed by a recruiter. */
export function translateCriterionLabel(label: string, t: EvaluationTranslator): string {
  if (label === "Experience") return t("labels.experience");
  if (label === "Education") return t("labels.education");
  return label;
}

function translateCompanies(companies: string, t: EvaluationTranslator): string {
  return companies
    .replace(/(^|, )Experience(?=$|, | \(\d+ yrs\))/g, (_, start: string) => start + t("labels.unknownCompany"))
    .replace(/ \((\d+) yrs\)/g, (_, years: string) => ` (${t("roleYears", { years: Number(years) })})`);
}

/**
 * A sentence of the rules engine in the reader's language. Anything the engine
 * did not write (an AI evaluation, a recruiter's note) is returned unchanged.
 */
export function translateEvaluationText(text: string, t: EvaluationTranslator): string {
  const found = parseEvaluationText(text);
  if (found) {
    const { key, values } = found;
    for (const name of ["evidence", "reason"]) {
      if (typeof values[name] === "string") values[name] = translateEvaluationText(values[name], t);
    }
    for (const name of ["companies", "roles"]) {
      if (typeof values[name] === "string") values[name] = translateCompanies(values[name], t);
    }
    if (values.company === UNKNOWN_COMPANY) values.company = t("labels.unknownCompany");
    return t(key, values);
  }
  // Strengths and gaps: "<criterion>: <sentence>". A label may contain ": " itself.
  for (let at = text.indexOf(": "); at > 0; at = text.indexOf(": ", at + 2)) {
    const sentence = text.slice(at + 2);
    if (parseEvaluationText(sentence)) {
      return `${translateCriterionLabel(text.slice(0, at), t)}: ${translateEvaluationText(sentence, t)}`;
    }
  }
  return text;
}
