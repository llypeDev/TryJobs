import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: async () => {
    throw new Error("outside request scope");
  },
  getLocale: async () => {
    throw new Error("outside request scope");
  },
}));

import { getLocale, getTranslations } from "./server";

describe("server translators outside a request", () => {
  it("uses the default language's catalog", async () => {
    const t = await getTranslations("language");
    expect(t("label")).toBe("Idioma");
  });
  it("accepts the object form with a namespace", async () => {
    const t = await getTranslations({ namespace: "language" } as never);
    expect(t("label")).toBe("Idioma");
  });
  it("uses the default language for the locale", async () => {
    expect(await getLocale()).toBe("pt-BR");
  });
});
