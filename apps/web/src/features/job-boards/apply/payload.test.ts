import { describe, expect, it } from "vitest";

import { parseIndeedApplication, parseTalentApplication, splitFullName } from "./payload";

describe("splitFullName", () => {
  it("takes the first word as the first name", () => {
    expect(splitFullName("  Maria da  Silva ")).toEqual({ firstName: "Maria", lastName: "da Silva" });
    expect(splitFullName("Cher")).toEqual({ firstName: "Cher", lastName: "" });
  });
});

describe("parseIndeedApplication", () => {
  const payload = {
    id: "apply-1",
    appliedOnMillis: 1797600000000,
    job: { jobId: "job-1", jobTitle: "Stock coordinator", jobCompany: "Acme Stores" },
    applicant: {
      fullName: "Ada Lovelace",
      firstName: "Ada",
      lastName: "Lovelace",
      email: "Ada.Lovelace@Example.test",
      phoneNumber: "5551234567",
      coverletter: "I would like to apply.",
      verified: true,
      resume: { file: { fileName: "ada.pdf", contentType: "application/pdf", data: "JVBERi0=" } },
    },
    screenerQuestionsAndAnswers: {
      url: "https://careers.example.test/questions",
      schemaVersion: "1.0",
      questionsAndAnswers: [
        { question: { id: "shift", type: "select" }, answer: { label: "Night", value: "Night" } },
        { question: { id: "why", type: "textarea" }, answer: "Close to home." },
      ],
    },
    analytics: { ip: "203.0.113.9", userAgent: "ExampleBrowser/1.0", sponsored: false },
    somethingNew: { ignored: true },
  };

  it("reads Indeed's application", () => {
    const parsed = parseIndeedApplication(payload);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.application).toMatchObject({
      externalId: "apply-1",
      jobId: "job-1",
      firstName: "Ada",
      lastName: "Lovelace",
      email: "ada.lovelace@example.test",
      phone: "5551234567",
      coverLetter: "I would like to apply.",
      resume: { fileName: "ada.pdf", base64: "JVBERi0=" },
      ipAddress: "203.0.113.9",
      userAgent: "ExampleBrowser/1.0",
    });
    expect([...parsed.application.answers]).toEqual([
      ["shift", { label: "Night", value: "Night" }],
      ["why", "Close to home."],
    ]);
  });

  it("falls back to the full name and reads answers sent without a schema version", () => {
    const parsed = parseIndeedApplication({
      job: { jobId: "job-1" },
      applicant: { fullName: "Grace Brewster Hopper", email: "grace@example.test" },
      questionsAndAnswers: { questionsAndAnswers: [{ question: { id: "why" }, answer: "Yes" }] },
    });
    expect(parsed).toMatchObject({
      ok: true,
      application: { firstName: "Grace", lastName: "Brewster Hopper", phone: null, coverLetter: null, resume: null, externalId: null },
    });
    expect(parsed.ok && parsed.application.answers.get("why")).toBe("Yes");
  });

  it("says what is missing instead of guessing", () => {
    expect(parseIndeedApplication(null)).toEqual({ ok: false, missing: "job" });
    expect(parseIndeedApplication({ job: { jobId: "job-1" }, applicant: { email: "a@example.test" } })).toEqual({
      ok: false,
      missing: "name",
    });
    expect(parseIndeedApplication({ job: { jobId: "job-1" }, applicant: { fullName: "Ada", email: "not-an-email" } })).toEqual({
      ok: false,
      missing: "email",
    });
  });
});

describe("parseTalentApplication", () => {
  it("reads Talent.com's application and its answers", () => {
    const parsed = parseTalentApplication({
      id: "60iiovDSr61jUlgw",
      applicant: {
        fullName: "Richard Roe",
        phoneNumber: "5555555555",
        email: "richard.roe@example.test",
        resume: { file: { fileName: "curriculum.pdf", contentType: "application/pdf", data: "JVBERi0=" } },
      },
      job: { jobCompany: "Acme Stores", jobId: "job-2", jobLocation: "CA", jobTitle: "General Labourer" },
      questions: {
        answers: [
          { id: "degree", value: "Master's degree" },
          { id: "favoriteanimals", values: ["0", "1"] },
        ],
        questions: [{ id: "degree", type: "text", question: "Highest degree?" }],
      },
      analytics: { ip: "198.51.100.7", useragent: "ExampleBrowser/2.0", device: "mobileapp" },
    });
    expect(parsed).toMatchObject({
      ok: true,
      application: {
        externalId: "60iiovDSr61jUlgw",
        jobId: "job-2",
        firstName: "Richard",
        lastName: "Roe",
        email: "richard.roe@example.test",
        phone: "5555555555",
        resume: { fileName: "curriculum.pdf" },
        ipAddress: "198.51.100.7",
        userAgent: "ExampleBrowser/2.0",
      },
    });
    expect(parsed.ok && [...parsed.application.answers]).toEqual([
      ["degree", "Master's degree"],
      ["favoriteanimals", ["0", "1"]],
    ]);
  });
});
