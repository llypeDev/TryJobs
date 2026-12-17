import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import pt from "../../messages/pt-BR.json";

import { errorMessageKey, knownErrorText, translateErrorText, type ErrorTranslator } from "./error-key";
import { issueText, localizeErrorText } from "./error-text";
import { translatorFor } from "./translator";

const t = translatorFor("pt-BR", "server.errors") as unknown as ErrorTranslator;

describe("error text", () => {
  it("translates a known English message", () => {
    expect(translateErrorText("Job not found.", t)).toBe("Vaga não encontrada.");
    expect(translateErrorText("You don't have permission to view offers.", t)).toBe(
      "Você não tem permissão para ver propostas.",
    );
  });

  it("carries numbers and quoted names into the translation", () => {
    expect(translateErrorText("At most 5 ranges per day.", t)).toBe("No máximo 5 intervalos por dia.");
    expect(
      translateErrorText('An active stage named "Teste prático" already exists on this job. Stage names must be unique.', t),
    ).toBe('Já existe uma etapa ativa chamada "Teste prático" nesta vaga. Os nomes das etapas precisam ser únicos.');
  });

  it("leaves unknown and already translated text alone", () => {
    expect(translateErrorText("535 Authentication failed", t)).toBe("535 Authentication failed");
    expect(translateErrorText("Vaga não encontrada.", t)).toBe("Vaga não encontrada.");
    expect(knownErrorText("", t)).toBeNull();
  });

  it("files every message under the key its English text produces", () => {
    for (const [key, message] of Object.entries(en.server.errors)) {
      const sample = message.replace(/\{q\d\}/g, "x").replace(/\{n\d\}/g, "1");
      expect(errorMessageKey(sample).key, message).toBe(key);
    }
  });

  it("has a Portuguese text for every message", () => {
    const untranslated = Object.entries(en.server.errors).filter(
      ([key, message]) => (pt.server.errors as Record<string, string>)[key] === message,
    );
    expect(untranslated).toEqual([]);
  });

  it("replaces Zod's own wording with the contextual text", async () => {
    expect(await issueText("Invalid input: expected string, received undefined", "Vaga inválida.")).toBe("Vaga inválida.");
    expect(await issueText("Too small: expected string to have >=1 characters", "Vaga inválida.")).toBe("Vaga inválida.");
    expect(await issueText(undefined, "Vaga inválida.")).toBe("Vaga inválida.");
    expect(await issueText("Add a job title to continue.", "x")).toBe("Informe o título da vaga para continuar.");
  });

  it("uses the default language outside a request", async () => {
    expect(await localizeErrorText("Offer not found.")).toBe("Proposta não encontrada.");
  });
});
