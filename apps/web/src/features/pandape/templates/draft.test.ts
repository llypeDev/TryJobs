import { describe, expect, it } from "vitest";

import { MAX_JOB_QUESTIONS, parseJobApplicationQuestionsStrict } from "@/features/jobs/config";

import { pandapeTemplateDraft, type PandapeQuestion } from "./draft";

const role = { key: "model:1", source: "model" as const, label: "Caixa - LJ Nova", code: "16", ids: [1, 2] };
const open = (id: number, question: string): PandapeQuestion => ({ idQuestionnaireQuestion: id, type: 1, question });

describe("pandapeTemplateDraft", () => {
  it("maps a model to a template", () => {
    const draft = pandapeTemplateDraft(
      role,
      {
        job: "Caixa ",
        description: "Venha!\n\nREQUISITOS:\n- Ensino médio;",
        idContractWorkType: 2,
        idWorkingHours: 1,
        idWorkMethod: 3,
        idStudy1Min: 3,
        skills: ["Vendas", " vendas ", "Excel"],
        tags: ["Varejo"],
        idLicenseList: [3, 99],
      },
      [
        open(5, "Pretensão salarial:"),
        {
          idQuestionnaireQuestion: 6,
          type: 2,
          question: "Pode viajar?",
          answers: [{ answer: "Sim" }, { answer: "Não " }, { answer: "sim" }],
        },
      ],
      [{ name: "Inscritos", sort: 2 }],
    );
    expect(draft).toEqual({
      key: "model:1",
      ids: [1, 2],
      name: "Caixa (LJ Nova)",
      title: "Caixa",
      roleCode: "16",
      employmentType: "full_time",
      workplaceType: "hybrid",
      education: "Ensino Médio",
      keywords: ["Vendas", "Excel", "Varejo", "CNH B"],
      introduction: "<p>Venha!</p>",
      sections: [{ title: "Requisitos", body: "<ul><li>Ensino médio</li></ul>" }],
      questions: [
        { id: "pandape-5", label: "Pretensão salarial", required: true, type: "textarea" },
        { id: "pandape-6", label: "Pode viajar?", required: true, type: "select", options: ["Sim", "Não"] },
      ],
      leftOutQuestions: [],
      folders: [{ name: "Inscritos", sort: 2 }],
    });
  });

  it("reads the contract and the hours", () => {
    const type = (idContractWorkType: number, idWorkingHours = 1) =>
      pandapeTemplateDraft(role, { idContractWorkType, idWorkingHours }, [], []).employmentType;
    expect([type(2), type(2, 5), type(4), type(19), type(17), type(9)]).toEqual([
      "full_time",
      "part_time",
      "internship",
      "part_time",
      "contract",
      "full_time",
    ]);
  });

  it("names a process after its title and a role without one after its label", () => {
    const process = { ...role, source: "process" as const, label: "Analista Fiscal" };
    expect(pandapeTemplateDraft(process, { job: "Analista Fiscal SR" }, [], [])).toMatchObject({
      name: "Analista Fiscal SR",
      title: "Analista Fiscal SR",
    });
    expect(pandapeTemplateDraft(role, {}, [], [])).toMatchObject({ name: "Caixa - LJ Nova", title: "Caixa - LJ Nova" });
  });

  it("keeps every question the form can hold, valid, and names the others", () => {
    const long = `Conte ${"uma longa história ".repeat(15)}`.trim();
    const questions = [open(1, long), ...Array.from({ length: 11 }, (_, index) => open(index + 2, `Pergunta ${index}`))];
    const draft = pandapeTemplateDraft(role, {}, [...questions, open(99, "  ")], []);
    expect(draft.questions).toHaveLength(MAX_JOB_QUESTIONS);
    expect(draft.leftOutQuestions).toEqual(["Pergunta 9", "Pergunta 10"]);
    expect(draft.questions[0]!.label.length).toBeLessThanOrEqual(160);
    expect(draft.questions[0]!.description).toBe(long);
    expect(parseJobApplicationQuestionsStrict(JSON.stringify(draft.questions)).issues).toEqual([]);
  });

  it("never brings sex, age, experience, salary or address", () => {
    const detail = { job: "Caixa", idSex: 1, ageMin: 18, ageMax: 30, idExperienceRange: 4, salaryMin: "1", cep: "0" };
    const text = JSON.stringify(pandapeTemplateDraft(role, detail, [], []));
    for (const field of ["idSex", "age", "xperience", "salary", "cep"]) expect(text).not.toContain(field);
  });
});
