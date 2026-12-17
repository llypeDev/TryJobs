import { describe, expect, it } from "vitest";

import { translatorFor } from "@/i18n/translator";

import { BENCHMARK_CORPUS, BENCHMARK_REFERENCE_DATE } from "./benchmark/corpus";
import {
  EVALUATION_TEXT_KEYS,
  evaluationText,
  parseEvaluationText,
  translateCriterionLabel,
  translateEvaluationText,
  type EvaluationTranslator,
} from "./evaluation-text";
import { evaluateCandidateWithRules } from "./rules";

const pt = translatorFor("pt-BR", "features.evaluationText") as unknown as EvaluationTranslator;
const en = translatorFor("en", "features.evaluationText") as unknown as EvaluationTranslator;

const SAMPLE = {
  title: "Vendedor",
  skill: "Excel",
  years: 2.5,
  required: 3,
  count: 2,
  question: "Qual?",
  answer: "Sim",
  evidence: "texto do currículo",
  target: "Vendedor",
  model: "m1",
  roles: "Acme (3 yrs), Globex",
  companies: "Acme, Globex",
  education: "Bacharelado",
  company: "Acme",
  related: "Planilhas",
  reason: "texto",
  verified: 3,
  total: 5,
  coverage: 60,
  confidence: 90,
};

describe("evaluation text", () => {
  for (const key of EVALUATION_TEXT_KEYS) {
    it(`recognizes ${key} and has a message for it`, () => {
      const text = evaluationText(key, SAMPLE);
      expect(text).not.toContain("{");
      expect(parseEvaluationText(text)?.key).toBe(key);
      const translated = translateEvaluationText(text, pt);
      expect(translated).not.toMatch(/features\.evaluationText|\{|\}/);
      expect(translateEvaluationText(text, en)).not.toMatch(/features\.evaluationText|\{|\}/);
      if (key !== "roleEvidence") expect(translated).not.toBe(text);
    });
  }

  it("leaves no sentence of the engine untranslated", () => {
    for (const fixture of BENCHMARK_CORPUS) {
      const { result, criterionResults } = evaluateCandidateWithRules({
        job: { ...fixture.job },
        candidate: { resumeText: fixture.resumeText, answers: fixture.answers ?? [] },
        referenceDate: BENCHMARK_REFERENCE_DATE,
      });
      const written = [
        result.summary,
        ...criterionResults.flatMap((item) => [item.evidence, item.missingReason]),
      ].filter((text): text is string => Boolean(text));
      for (const text of written) expect(parseEvaluationText(text), text).not.toBeNull();
      for (const text of [...result.strengths, ...result.gaps]) {
        expect(translateEvaluationText(text, pt), text).not.toMatch(
          /\b(?:years|yrs|verified|requirement|detected|Unverified|Declared in|No explicit)\b/,
        );
      }
    }
  });

  it("writes numbers, employers and nested sentences for the reader", () => {
    expect(
      translateEvaluationText(
        evaluationText("experienceMet", { years: 2.7, count: 2, required: 0.5, roles: "Acme (3 yrs), Experience (1 yrs)" }),
        pt,
      ),
    ).toBe("2,7 anos de experiência comprovados em 2 cargos (atende ao mínimo de 0,5 ano): Acme (3 anos), Empresa não informada (1 ano).");
    expect(translateEvaluationText('Acme (Vendedor): "Held role: Vendedor"', pt)).toBe('Acme (Vendedor): "Ocupou o cargo: Vendedor"');
    expect(translateEvaluationText('Excel: Declared in Skills section: "Excel, SAP"', pt)).toBe(
      'Excel: Declarado na seção de competências: "Excel, SAP"',
    );
    expect(translateEvaluationText("Education: No formal education history detected in the resume.", pt)).toMatch(/^Formação: /);
  });

  it("does not touch text the engine did not write", () => {
    for (const text of ["Boa comunicação: lidera reuniões com clientes.", "Strong Python background", "Nota: 10"]) {
      expect(translateEvaluationText(text, pt)).toBe(text);
    }
    expect(translateCriterionLabel("Excel", pt)).toBe("Excel");
    expect(translateCriterionLabel("Experience", pt)).toBe("Experiência");
  });
});
