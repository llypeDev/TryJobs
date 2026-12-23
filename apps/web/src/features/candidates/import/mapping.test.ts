import { describe, expect, it } from "vitest";

import { locales } from "@/i18n/config";
import { translatorFor } from "@/i18n/translator";

import { autoMapColumns, TEMPLATE_FIELDS } from "./mapping";

describe("autoMapColumns", () => {
  it("maps Portuguese headers, accents ignored", () => {
    expect(
      autoMapColumns(["Nome", "Sobrenome", "E-mail", "Celular", "Cidade", "Endereço", "Cargo"]),
    ).toEqual({ firstName: 0, lastName: 1, email: 2, phone: 3, location: 4, headline: 6 });
  });

  it.each(locales)("maps every column of the template downloaded in %s", (locale) => {
    const t = translatorFor(locale, "labels.candidates.importFields");
    const headers = TEMPLATE_FIELDS.map((key) => t(key));
    expect(autoMapColumns(headers)).toEqual(
      Object.fromEntries(TEMPLATE_FIELDS.map((key, index) => [key, index])),
    );
  });

  it("treats a lone name column as the full name", () => {
    expect(autoMapColumns(["Nome", "Email"])).toEqual({ fullName: 0, email: 1 });
    expect(autoMapColumns(["Full name", "Email"])).toEqual({ fullName: 0, email: 1 });
  });
});
