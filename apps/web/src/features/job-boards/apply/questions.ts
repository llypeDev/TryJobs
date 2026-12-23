import { createHash } from "node:crypto";

import {
  hasRequiredProfileLink,
  isFieldRequired,
  type ApplicationFieldVisibility,
  type JobApplicationConfig,
} from "@/features/jobs/config";

/**
 * The application form a job site shows when candidates apply there (Indeed
 * Apply, Talent Apply), pure: the job's own questions and the privacy text in
 * the JSON each site documents, and the way back from a site's answers to
 * TryJobs answers.
 *
 * - Indeed: docs.indeed.com/indeed-apply/screener-questions
 * - Talent.com: talent.com/integrations ("Including screening questions")
 */

export type BoardApplyKind = "indeed" | "talent";

/** The privacy text a candidate reads on the site before applying. */
export type BoardApplyPrivacy = {
  /** The workspace has legal pages, so the candidate must tick a box. */
  consentRequired: boolean;
  text: string;
  /** Label of the only answer to the consent question, and of a job's own consent questions without one. */
  agreeLabel: string;
  disagreeLabel: string;
};

/** Id of the privacy item in a site's form. Never a job question id (those are slugs without this prefix). */
export const PRIVACY_QUESTION_ID = "tryjobs-privacy";

type BoardOption = { value: string; label: string };

export type BoardQuestion =
  | { id: string; type: "information"; text: string }
  | { id: string; type: "text" | "textarea"; question: string; required?: true }
  | { id: string; type: "select"; question: string; required?: true; options: BoardOption[] };

/** The three states a site accepts for name, phone, cover letter and resume. */
export type BoardFieldMode = "required" | "optional" | "hidden";

export function boardFieldMode(visibility: ApplicationFieldVisibility): BoardFieldMode {
  return visibility === "disabled" ? "hidden" : visibility;
}

/**
 * What stops a job from taking applications on a job site: a field the job
 * requires that those sites cannot ask for. Such a job stays in the feed and
 * sends candidates to the career page instead. Null when nothing stops it.
 */
export function boardApplyBlocker(config: JobApplicationConfig): string | null {
  const { personal, profile } = config.sections;
  if (isFieldRequired(personal.address)) return "address";
  if (isFieldRequired(personal.photo)) return "photo";
  if (isFieldRequired(personal.headline)) return "headline";
  if (isFieldRequired(profile.education)) return "education";
  if (isFieldRequired(profile.experience)) return "experience";
  if (
    hasRequiredProfileLink(config.profileLinks) ||
    isFieldRequired(profile.linkedinUrl) ||
    isFieldRequired(profile.githubUrl) ||
    isFieldRequired(profile.websiteUrl)
  ) {
    return "links";
  }
  return null;
}

const AGREE = "agree";
const DISAGREE = "disagree";

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** A heading and a body: Indeed takes a little HTML in `information`, Talent.com plain text. */
function informationText(kind: BoardApplyKind, title: string | null, body: string | null): string {
  const parts = [title?.trim(), body?.trim()].filter((part): part is string => Boolean(part));
  if (kind === "talent") return parts.join("\n\n");
  const [first, second] = parts;
  if (first && second && title?.trim()) {
    return `<b>${escapeHtml(first)}</b><br>${escapeHtml(second).replace(/\n/g, "<br>")}`;
  }
  return parts.map((part) => escapeHtml(part).replace(/\n/g, "<br>")).join("<br>");
}

/**
 * The form a site shows for this job: the privacy text first (a box to tick
 * when the workspace asks for consent, a notice otherwise), then the job's
 * questions in the types both sites share.
 */
export function boardApplyQuestions(
  kind: BoardApplyKind,
  config: JobApplicationConfig,
  privacy: BoardApplyPrivacy,
): BoardQuestion[] {
  const questions: BoardQuestion[] = [];
  if (privacy.consentRequired) {
    questions.push({
      id: PRIVACY_QUESTION_ID,
      type: "select",
      question: privacy.text,
      required: true,
      options: [{ value: AGREE, label: privacy.agreeLabel }],
    });
  } else {
    questions.push({ id: PRIVACY_QUESTION_ID, type: "information", text: informationText(kind, null, privacy.text) });
  }

  for (const question of config.questions) {
    const required = question.required ? ({ required: true } as const) : {};
    switch (question.type) {
      case "info":
        questions.push({
          id: question.id,
          type: "information",
          text: informationText(kind, question.label, question.description ?? null),
        });
        break;
      case "textarea":
        questions.push({ id: question.id, type: "textarea", question: question.label, ...required });
        break;
      case "select":
        questions.push({
          id: question.id,
          type: "select",
          question: question.label,
          ...required,
          options: (question.options ?? []).map((option) => ({ value: option, label: option })),
        });
        break;
      case "consent":
        if (question.description?.trim()) {
          questions.push({
            id: `${question.id}-details`,
            type: "information",
            text: informationText(kind, null, question.description),
          });
        }
        questions.push({
          id: question.id,
          type: "select",
          question: question.label,
          ...required,
          options: [
            { value: AGREE, label: question.agreeLabel?.trim() || privacy.agreeLabel },
            { value: DISAGREE, label: question.disagreeLabel?.trim() || privacy.disagreeLabel },
          ],
        });
        break;
      default:
        // `text` and `url`: one line of text on the site.
        questions.push({ id: question.id, type: "text", question: question.label, ...required });
    }
  }
  return questions;
}

/** The questions file as each site reads it. */
export function boardApplyQuestionsDocument(
  kind: BoardApplyKind,
  config: JobApplicationConfig,
  privacy: BoardApplyPrivacy,
): unknown {
  const questions = boardApplyQuestions(kind, config, privacy);
  return kind === "indeed" ? { schemaVersion: "1.0", screenerQuestions: { questions } } : questions;
}

/**
 * Changes whenever the form changes. Sites cache a questions address for up to
 * a day, so the address carries this and a changed form is read at once.
 */
export function boardApplyQuestionsVersion(config: JobApplicationConfig, privacy: BoardApplyPrivacy): string {
  return createHash("sha256")
    .update(JSON.stringify(boardApplyQuestions("indeed", config, privacy)))
    .digest("base64url")
    .slice(0, 12);
}

/** One answer as text, whatever shape the site sent it in (text, `{label, value}`, a list). */
function answerText(raw: unknown): string {
  if (raw == null) return "";
  if (typeof raw === "string") return raw.trim();
  if (typeof raw === "number" || typeof raw === "boolean") return String(raw);
  if (Array.isArray(raw)) return raw.map(answerText).filter(Boolean).join(", ");
  if (typeof raw === "object") {
    const { value, label } = raw as { value?: unknown; label?: unknown };
    return answerText(value) || answerText(label);
  }
  return "";
}

const MAX_ANSWER_LENGTH = 10_000;

/**
 * A site's answers as TryJobs stores them, by question id. An answer that is
 * not one of a question's options is kept as written: the application is
 * accepted first and read by a person, never refused for its answers.
 */
export function boardApplyAnswers(
  config: JobApplicationConfig,
  privacy: Pick<BoardApplyPrivacy, "agreeLabel" | "disagreeLabel">,
  raw: ReadonlyMap<string, unknown>,
): { answers: Record<string, string>; privacyAccepted: boolean } {
  const answers: Record<string, string> = {};
  for (const question of config.questions) {
    if (question.type === "info") continue;
    const text = answerText(raw.get(question.id)).slice(0, MAX_ANSWER_LENGTH);
    if (question.type === "consent") {
      const agree = question.agreeLabel?.trim() || privacy.agreeLabel;
      const disagree = question.disagreeLabel?.trim() || privacy.disagreeLabel;
      answers[question.id] = text === AGREE || text === agree ? AGREE : text === DISAGREE || text === disagree ? DISAGREE : "";
      continue;
    }
    answers[question.id] = text;
  }
  const privacyAnswer = answerText(raw.get(PRIVACY_QUESTION_ID));
  return { answers, privacyAccepted: privacyAnswer === AGREE || (privacyAnswer !== "" && privacyAnswer === privacy.agreeLabel) };
}
