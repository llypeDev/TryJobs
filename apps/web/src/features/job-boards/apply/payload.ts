/**
 * The application a job site posts when a candidate applies there, pure: read
 * each site's JSON into one shape. Missing fields read as empty and unknown
 * ones are ignored, as both sites ask.
 *
 * - Indeed: docs.indeed.com/indeed-apply/application-data
 * - Talent.com: talent.com/integrations ("Application data delivery")
 */

export type BoardApplication = {
  /** The site's own id for this application, for logs. */
  externalId: string | null;
  /** The job as sent in the feed (`referencenumber`). */
  jobId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  coverLetter: string | null;
  resume: { fileName: string; base64: string } | null;
  /** Answers by question id, in whatever shape the site sent them. */
  answers: Map<string, unknown>;
  ipAddress: string | null;
  userAgent: string | null;
};

export type ParsedBoardApplication =
  | { ok: true; application: BoardApplication }
  | { ok: false; missing: "job" | "name" | "email" };

type Json = Record<string, unknown>;

function object(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}

function text(value: unknown, max: number): string {
  if (typeof value === "number") return String(value);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** "Maria da Silva" → first "Maria", last "da Silva". One word has no last name. */
export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  return { firstName: words[0] ?? "", lastName: words.slice(1).join(" ") };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resumeFile(applicant: Json): BoardApplication["resume"] {
  const file = object(object(applicant.resume).file);
  const base64 = typeof file.data === "string" ? file.data : "";
  if (!base64) return null;
  return { fileName: text(file.fileName, 200) || "resume", base64 };
}

/** `[{ id, value | values }]` (Talent.com, and Indeed before schema versions). */
function collectFlatAnswers(target: Map<string, unknown>, list: unknown) {
  if (!Array.isArray(list)) return;
  for (const entry of list) {
    const { id, value, values } = object(entry);
    if (typeof id === "string" && id) target.set(id, value ?? values);
  }
}

/** `[{ question: { id }, answer }]` (Indeed). */
function collectQuestionAnswers(target: Map<string, unknown>, list: unknown) {
  if (!Array.isArray(list)) return;
  for (const entry of list) {
    const { question, answer } = object(entry);
    const id = object(question).id;
    if (typeof id === "string" && id) target.set(id, answer);
  }
}

function build(input: {
  body: Json;
  answers: Map<string, unknown>;
  userAgent: unknown;
}): ParsedBoardApplication {
  const applicant = object(input.body.applicant);
  const jobId = text(object(input.body.job).jobId, 256);
  if (!jobId) return { ok: false, missing: "job" };
  const split = splitFullName(text(applicant.fullName, 200));
  const firstName = (text(applicant.firstName, 100) || split.firstName).slice(0, 100);
  const lastName = (text(applicant.lastName, 100) || split.lastName).slice(0, 100);
  if (!firstName) return { ok: false, missing: "name" };
  const email = text(applicant.email, 254).toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, missing: "email" };
  return {
    ok: true,
    application: {
      externalId: text(input.body.id, 200) || null,
      jobId,
      firstName,
      lastName,
      email,
      phone: text(applicant.phoneNumber, 40) || null,
      coverLetter: text(applicant.coverletter ?? applicant.coverLetter, 10_000) || null,
      resume: resumeFile(applicant),
      answers: input.answers,
      ipAddress: text(object(input.body.analytics).ip, 64) || null,
      userAgent: text(input.userAgent, 500) || null,
    },
  };
}

export function parseIndeedApplication(payload: unknown): ParsedBoardApplication {
  const body = object(payload);
  const answers = new Map<string, unknown>();
  // `questionsAndAnswers` replaces `screenerQuestionsAndAnswers` when the questions file has no schema version.
  for (const key of ["screenerQuestionsAndAnswers", "questionsAndAnswers"]) {
    collectQuestionAnswers(answers, object(body[key]).questionsAndAnswers);
  }
  collectFlatAnswers(answers, object(body.questions).answers);
  return build({ body, answers, userAgent: object(body.analytics).userAgent });
}

export function parseTalentApplication(payload: unknown): ParsedBoardApplication {
  const body = object(payload);
  const answers = new Map<string, unknown>();
  collectFlatAnswers(answers, object(body.questions).answers);
  return build({ body, answers, userAgent: object(body.analytics).useragent });
}
