import { describe, expect, it } from "vitest";

import { extractResumeAutofillFields } from "./resume-autofill";

describe("extractResumeAutofillFields", () => {
  it("extracts basic contact fields from resume text", () => {
    const result = extractResumeAutofillFields({
      fileName: "ada-lovelace-resume.pdf",
      text: `
        Ada Lovelace
        ada@example.com
        +56 9 1234 5678
        Santiago, Chile
        https://linkedin.com/in/ada
        https://github.com/ada
        https://ada.dev
      `,
    });

    expect(result).toMatchObject({
      firstName: "Ada",
      lastName: "Lovelace",
      email: "ada@example.com",
      phone: "+56 9 1234 5678",
      location: "Santiago, Chile",
      linkedinUrl: "https://linkedin.com/in/ada",
      githubUrl: "https://github.com/ada",
      websiteUrl: "https://ada.dev",
    });
  });

  it("falls back to filename for candidate name", () => {
    const result = extractResumeAutofillFields({
      fileName: "grace-hopper-cv.pdf",
      text: "",
    });

    expect(result.firstName).toBe("Grace");
    expect(result.lastName).toBe("Hopper");
  });

  it("extracts skills from the lexicon and job keywords without false positives", () => {
    const result = extractResumeAutofillFields({
      fileName: "dev.pdf",
      text: "Built apps with React, TypeScript, Drizzle and PostgreSQL. Also C++ and .NET.",
      jobKeywords: ["Drizzle", "Kubernetes"],
    });

    expect(result.skills).toContain("React");
    expect(result.skills).toContain("TypeScript");
    expect(result.skills).toContain("PostgreSQL");
    expect(result.skills).toContain("C++");
    expect(result.skills).toContain(".NET");
    // Job keyword present in text is detected; absent one is not.
    expect(result.skills).toContain("Drizzle");
    expect(result.skills).not.toContain("Kubernetes");
    // "TypeScript" must not also register a bare "Java" match.
    expect(result.skills).not.toContain("Java");
  });

  it("infers experience from an explicit phrase", () => {
    const result = extractResumeAutofillFields({
      fileName: "x.pdf",
      text: "Senior engineer with 7+ years of experience leading teams.",
    });

    expect(result.experienceYears).toBe(7);
  });

  it("infers experience from a date range when no phrase exists", () => {
    const result = extractResumeAutofillFields({
      fileName: "x.pdf",
      text: "Software Engineer, Acme Corp (2018 - present).",
      referenceYear: 2025,
    });

    expect(result.experienceYears).toBe(7);
  });

  it("detects the highest education level (ES/EN)", () => {
    expect(
      extractResumeAutofillFields({
        fileName: "x.pdf",
        text: "Master of Science in Computer Science, MIT.",
      }).education,
    ).toBe("Master's degree");

    expect(
      extractResumeAutofillFields({
        fileName: "x.pdf",
        text: "Licenciatura en Ingeniería Informática.",
      }).education,
    ).toBe("Bachelor's degree");
  });

  it("returns no enriched fields for empty text", () => {
    const result = extractResumeAutofillFields({ fileName: "x.pdf", text: "" });
    expect(result.skills).toBeUndefined();
    expect(result.experienceYears).toBeUndefined();
    expect(result.education).toBeUndefined();
  });

  it.each([
    ["Doutorado em Química", "PhD"],
    ["Pós-graduação em Gestão de Pessoas", "Master's degree"],
    ["MBA em Varejo", "Master's degree"],
    ["Bacharelado em Administração", "Bachelor's degree"],
    ["Graduação em Logística", "Bachelor's degree"],
    ["Tecnólogo em Processos Gerenciais", "Bachelor's degree"],
    ["Técnico em Enfermagem", "Associate degree"],
    ["Ensino médio completo", "High school"],
    ["ENSINO MÉDIO", "High school"],
  ])("reads a Brazilian education level: %s", (text, expected) => {
    expect(extractResumeAutofillFields({ fileName: "cv.pdf", text }).education).toBe(expected);
  });

  it("does not read an address or a trade as a degree", () => {
    const read = (text: string) => extractResumeAutofillFields({ fileName: "cv.pdf", text }).education;
    expect(read("Rua Doutor Flores, 100")).toBeUndefined();
    expect(read("Mestre de obras")).toBeUndefined();
  });

  it("reads years of experience in Portuguese", () => {
    const result = extractResumeAutofillFields({ fileName: "cv.pdf", text: "8 anos de experiência em vendas" });
    expect(result.experienceYears).toBe(8);
  });

  it("does not take the candidate's age or school years for work experience", () => {
    const text = [
      "Joana Exemplo",
      "Brasileira, solteira, 32 anos",
      "Salvador/BA",
      "ESCOLARIDADE",
      "Ensino médio completo - Colégio Exemplo (2010)",
      "EXPERIÊNCIA PROFISSIONAL",
      "Empresa: Lojas Exemplo",
      "Cargo: Vendedora",
      "Período: 01/03/2018 a 15/05/2021",
      "Atividades: atendimento ao cliente e vendas",
    ].join("\n");
    const read = (value: string) =>
      extractResumeAutofillFields({ fileName: "cv.pdf", text: value, referenceYear: 2026 });

    expect(read(text)).toMatchObject({ experienceYears: 3, education: "High school" });
    const withoutJobs = text.slice(0, text.indexOf("EXPERIÊNCIA")) + "OBJETIVO\nAtuar na área de vendas e atendimento.";
    expect(read(withoutJobs).experienceYears).toBeUndefined();
  });

  it.each(["CURRÍCULO\nJoana Exemplo", "Curriculum Vitae\nDados pessoais\nNome: Joana Exemplo"])(
    "skips the resume's own title when looking for the name: %j",
    (text) => {
      expect(extractResumeAutofillFields({ fileName: "cv.pdf", text })).toMatchObject({
        firstName: "Joana",
        lastName: "Exemplo",
      });
    },
  );

  it("does not credit a course the candidate has not finished", () => {
    const text = "Ensino superior incompleto em Administração";
    expect(extractResumeAutofillFields({ fileName: "cv.pdf", text }).education).toBe("High school");
  });
});
