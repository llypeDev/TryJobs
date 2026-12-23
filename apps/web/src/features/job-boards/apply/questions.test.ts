import { describe, expect, it } from "vitest";

import { defaultJobApplicationConfig, type JobApplicationConfig } from "@/features/jobs/config";

import {
  PRIVACY_QUESTION_ID,
  boardApplyAnswers,
  boardApplyBlocker,
  boardApplyQuestions,
  boardApplyQuestionsDocument,
  boardApplyQuestionsVersion,
  type BoardApplyPrivacy,
} from "./questions";

const notice: BoardApplyPrivacy = { consentRequired: false, text: "By applying you agree.", agreeLabel: "I agree", disagreeLabel: "I do not agree" };
const consent: BoardApplyPrivacy = { consentRequired: true, text: "I agree to the privacy policy.", agreeLabel: "I agree", disagreeLabel: "I do not agree" };

function config(overrides: Partial<JobApplicationConfig> = {}): JobApplicationConfig {
  return { ...defaultJobApplicationConfig, ...overrides };
}

const questions: JobApplicationConfig["questions"] = [
  { id: "shift", label: "Which shift do you prefer?", type: "select", required: true, options: ["Morning", "Night"] },
  { id: "why", label: "Why this job?", type: "textarea", required: false },
  { id: "portfolio", label: "Portfolio address", type: "url", required: false },
  { id: "intro", label: "Before you go on", type: "info", required: false, description: "Two more questions.\nAlmost done." },
  {
    id: "travel",
    label: "This job needs travel",
    type: "consent",
    required: true,
    description: "About one week a month.",
    agreeLabel: "I can travel",
    disagreeLabel: "I cannot travel",
  },
];

describe("boardApplyBlocker", () => {
  it("lets a job with the default form take applications on a job site", () => {
    expect(boardApplyBlocker(config())).toBeNull();
  });

  it("stops a job that requires what a job site cannot ask for", () => {
    const sections = defaultJobApplicationConfig.sections;
    expect(
      boardApplyBlocker(config({ sections: { ...sections, personal: { ...sections.personal, address: { visibility: "required" } } } })),
    ).toBe("address");
    expect(
      boardApplyBlocker(config({ sections: { ...sections, profile: { ...sections.profile, experience: { visibility: "required" } } } })),
    ).toBe("experience");
    expect(
      boardApplyBlocker(
        config({ profileLinks: { ...defaultJobApplicationConfig.profileLinks, linkedin: { enabled: true, required: true } } }),
      ),
    ).toBe("links");
    // A required phone, resume or cover letter is fine: the sites ask for those.
    expect(
      boardApplyBlocker(config({ sections: { ...sections, personal: { ...sections.personal, phone: { visibility: "required" } } } })),
    ).toBeNull();
  });
});

describe("boardApplyQuestions", () => {
  it("starts with the privacy notice when the workspace has no legal pages", () => {
    expect(boardApplyQuestions("talent", config(), notice)).toEqual([
      { id: PRIVACY_QUESTION_ID, type: "information", text: "By applying you agree." },
    ]);
  });

  it("asks for consent when the workspace has legal pages", () => {
    expect(boardApplyQuestions("indeed", config(), consent)[0]).toEqual({
      id: PRIVACY_QUESTION_ID,
      type: "select",
      question: "I agree to the privacy policy.",
      required: true,
      options: [{ value: "agree", label: "I agree" }],
    });
  });

  it("writes each kind of job question in the types the sites share", () => {
    const [, shift, why, portfolio, intro, details, travel] = boardApplyQuestions("indeed", config({ questions }), notice);
    expect(shift).toEqual({
      id: "shift",
      type: "select",
      question: "Which shift do you prefer?",
      required: true,
      options: [
        { value: "Morning", label: "Morning" },
        { value: "Night", label: "Night" },
      ],
    });
    expect(why).toEqual({ id: "why", type: "textarea", question: "Why this job?" });
    expect(portfolio).toEqual({ id: "portfolio", type: "text", question: "Portfolio address" });
    expect(intro).toEqual({
      id: "intro",
      type: "information",
      text: "<b>Before you go on</b><br>Two more questions.<br>Almost done.",
    });
    expect(details).toEqual({ id: "travel-details", type: "information", text: "About one week a month." });
    expect(travel).toEqual({
      id: "travel",
      type: "select",
      question: "This job needs travel",
      required: true,
      options: [
        { value: "agree", label: "I can travel" },
        { value: "disagree", label: "I cannot travel" },
      ],
    });
  });

  it("gives Talent.com plain text and Indeed escaped HTML in notices", () => {
    const info: JobApplicationConfig["questions"] = [
      { id: "note", label: "R&D <team>", type: "info", required: false, description: "Line one" },
    ];
    expect(boardApplyQuestions("talent", config({ questions: info }), notice)[1]).toMatchObject({
      text: "R&D <team>\n\nLine one",
    });
    expect(boardApplyQuestions("indeed", config({ questions: info }), notice)[1]).toMatchObject({
      text: "<b>R&amp;D &lt;team&gt;</b><br>Line one",
    });
  });

  it("wraps the questions as each site reads them", () => {
    expect(boardApplyQuestionsDocument("indeed", config(), notice)).toEqual({
      schemaVersion: "1.0",
      screenerQuestions: { questions: boardApplyQuestions("indeed", config(), notice) },
    });
    expect(Array.isArray(boardApplyQuestionsDocument("talent", config(), notice))).toBe(true);
  });

  it("changes the version when the form or the privacy text changes", () => {
    const base = boardApplyQuestionsVersion(config({ questions }), notice);
    expect(base).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(boardApplyQuestionsVersion(config({ questions }), notice)).toBe(base);
    expect(boardApplyQuestionsVersion(config({ questions: questions.slice(1) }), notice)).not.toBe(base);
    expect(boardApplyQuestionsVersion(config({ questions }), consent)).not.toBe(base);
  });
});

describe("boardApplyAnswers", () => {
  const form = config({ questions });

  it("reads answers in every shape a site sends", () => {
    const raw = new Map<string, unknown>([
      ["shift", { label: "Night", value: "Night" }],
      ["why", "  Close to home.  "],
      ["portfolio", ["https://example.test/a", "https://example.test/b"]],
      ["travel", "I can travel"],
      ["intro", "ignored"],
      ["unknown", "ignored"],
      [PRIVACY_QUESTION_ID, { value: "agree", label: "I agree" }],
    ]);
    expect(boardApplyAnswers(form, consent, raw)).toEqual({
      answers: {
        shift: "Night",
        why: "Close to home.",
        portfolio: "https://example.test/a, https://example.test/b",
        travel: "agree",
      },
      privacyAccepted: true,
    });
  });

  it("keeps an answer that is not one of the options and never invents consent", () => {
    const raw = new Map<string, unknown>([
      ["shift", "Afternoon"],
      ["travel", "maybe"],
    ]);
    expect(boardApplyAnswers(form, consent, raw)).toEqual({
      answers: { shift: "Afternoon", why: "", portfolio: "", travel: "" },
      privacyAccepted: false,
    });
    expect(boardApplyAnswers(form, consent, new Map([[PRIVACY_QUESTION_ID, "I agree"]])).privacyAccepted).toBe(true);
    expect(boardApplyAnswers(form, consent, new Map([[PRIVACY_QUESTION_ID, "no"]])).privacyAccepted).toBe(false);
  });
});
