import { describe, expect, it } from "vitest";

import { translatorFor } from "@/i18n/translator";

import { educationLevelLabel } from "./education-level";

describe("educationLevelLabel", () => {
  it("shows a recognized level in the reader's language and other text unchanged", () => {
    const t = translatorFor("pt-BR", "labels.candidates.educationLevels");
    expect(educationLevelLabel("High school", t)).toBe("Ensino médio");
    expect(educationLevelLabel("Administração, UFRGS", t)).toBe("Administração, UFRGS");
  });
});
