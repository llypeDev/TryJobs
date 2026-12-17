import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import { translatorFor } from "@/i18n/translator";

import { localizeIntegration } from "./integration-copy";

const t = translatorFor("pt-BR", "labels.integrations") as unknown as Parameters<typeof localizeIntegration>[1];

describe("localizeIntegration", () => {
  it("translates the text and keeps brand names", () => {
    const slack = localizeIntegration({ slug: "slack", name: "Slack", description: "x", detail: "y" }, t);
    expect(slack.name).toBe("Slack");
    expect(slack.description).toBe("Compartilhe novidades das contratações com a sua equipe.");
    expect(localizeIntegration({ slug: "job-feeds", name: "Job feeds", description: "x", detail: "y" }, t).name).toBe(
      "Outros sites de vagas",
    );
  });

  it("has a description and a detail for every entry", () => {
    for (const [slug, entry] of Object.entries(en.labels.integrations.items)) {
      expect(entry, slug).toMatchObject({ description: expect.any(String), detail: expect.any(String) });
    }
  });
});
