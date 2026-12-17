import { describe, expect, it } from "vitest";

import { CAREER_PRESETS, DEFAULT_PRESET_COPY, careerTemplates } from "@/features/career-page/config";
import { contrastRatio } from "@/features/career-page/color";
import { presetCopies } from "@/features/career-page/preset-copy";
import type { Translate } from "@/features/career-page/translate";

import { locales } from "@/i18n/config";

import {
  accentContrastWarnings,
  changeLanguage,
  errorsBySection,
  readableShade,
  resetDesign,
  resetEverything,
  validateConfig,
} from "./builder-logic";
import { TEMPLATE_CAPABILITIES } from "./template-capabilities";

function customised() {
  const c = CAREER_PRESETS.playful();
  c.hero.headline = "Build with us";
  c.intro.body = "<p>Our story</p>";
  c.faq.items = [{ q: "Remote?", a: "Yes" }];
  c.seo = { indexable: false, title: "Jobs", description: "d", faviconUrl: "/f.png", socialImageUrl: null };
  c.footer = { socials: [{ platform: "x", url: "https://x.com/acme" }], legalLinks: ["privacy-policy"] };
  c.theme = { mode: "dark", background: "#111111", font: "mono", accent: "#ff0000", rounded: "sharp" };
  c.hero.overlay = "none";
  c.positions.filters = [];
  return c;
}

describe("resetDesign", () => {
  it("restores the template look and keeps content, SEO and footer", () => {
    const next = resetDesign(customised());
    const preset = CAREER_PRESETS.playful();
    expect(next.theme).toEqual(preset.theme);
    expect(next.hero.overlay).toBe(preset.hero.overlay);
    expect(next.positions.filters).toEqual(preset.positions.filters);
    expect(next.hero.headline).toBe("Build with us");
    expect(next.intro.body).toBe("<p>Our story</p>");
    expect(next.faq.items).toHaveLength(1);
    expect(next.seo.indexable).toBe(false);
    expect(next.seo.title).toBe("Jobs");
    expect(next.footer.socials).toHaveLength(1);
    expect(next.footer.legalLinks).toEqual(["privacy-policy"]);
  });

  it("does not mutate its input", () => {
    const input = customised();
    resetDesign(input);
    expect(input.theme.accent).toBe("#ff0000");
  });

  it("resetEverything returns the bare preset", () => {
    expect(resetEverything(customised())).toEqual(CAREER_PRESETS.playful());
  });

  it("resetEverything seeds the site language's text and keeps the language", () => {
    const spanish = { ...customised(), language: "es" as const };
    const copy = { ...DEFAULT_PRESET_COPY, joinUs: "Únete a nosotros" };
    const next = resetEverything(spanish, copy);
    expect(next.language).toBe("es");
    expect(next.hero.headline).toBe("Únete a nosotros");
  });

  it("resetDesign keeps the site language", () => {
    expect(resetDesign({ ...customised(), language: "de" }).language).toBe("de");
  });
});

describe("changeLanguage", () => {
  const copies = presetCopies();

  it("turns an untouched template into the same template in the new language", () => {
    for (const template of careerTemplates) {
      for (const from of locales) {
        for (const to of locales) {
          expect(
            changeLanguage(CAREER_PRESETS[template](copies[from], from), to, copies),
            `${template}: ${from} to ${to}`,
          ).toEqual(CAREER_PRESETS[template](copies[to], to));
        }
      }
    }
  });

  it("keeps what the recruiter wrote and everything that is not seed text", () => {
    const page = CAREER_PRESETS.playful(copies.en, "en");
    page.hero.headline = "Build with us";
    page.hero.subhead = "Open positions";
    page.positions.title = "Our open positions in Porto Alegre";
    page.intro.body = `<p>${copies.en.playfulIntro}</p><p>And we have a dog.</p>`;
    page.values.items[0] = { title: "Fast", body: copies.en.valueAgileBody };
    page.overview.stats[1].value = "120";
    page.faq.items = [{ q: "Remote?", a: "Yes" }];
    page.footer = { socials: [{ platform: "x", url: "https://x.com/acme" }], legalLinks: ["privacy-policy"] };
    page.seo.title = "Careers";

    const next = changeLanguage(page, "pt-BR", copies);

    expect(next.hero.headline).toBe("Build with us");
    expect(next.hero.subhead).toBe("Open positions");
    expect(next.positions.title).toBe("Our open positions in Porto Alegre");
    expect(next.intro.body).toBe(page.intro.body);
    expect(next.values.items[0]).toEqual({ title: "Fast", body: copies["pt-BR"].valueAgileBody });
    expect(next.overview.stats[1]).toEqual({ label: "Equipe", value: "120", icon: "users" });
    expect(next.faq).toEqual({ ...page.faq, title: "Perguntas frequentes" });
    expect(next.footer).toEqual(page.footer);
    expect(next.seo).toEqual(page.seo);
    expect(next.theme).toEqual(page.theme);
  });

  it("swaps text seeded by a template used before the current one", () => {
    const page = { ...CAREER_PRESETS.minimal(copies.en, "en"), template: "playful" as const };
    const next = changeLanguage(page, "pt-BR", copies);
    expect(next.template).toBe("playful");
    expect(next.positions.title).toBe("Vagas abertas");
    expect(changeLanguage(next, "en", copies).positions.title).toBe("Open positions");
  });

  it("swaps seed text left behind in another language", () => {
    const page = { ...CAREER_PRESETS.minimal(copies.en, "en"), language: "es" as const };
    expect(changeLanguage(page, "pt-BR", copies).positions.title).toBe("Vagas abertas");
  });

  it("recognises the untouched intro after the rich text editor wrapped it", () => {
    const page = CAREER_PRESETS.playful(copies.en, "en");
    page.intro.body = `<p>${copies.en.playfulIntro}</p>`;
    expect(changeLanguage(page, "pt-BR", copies).intro.body).toBe(copies["pt-BR"].playfulIntro);
  });

  it("does not mutate its input", () => {
    const page = CAREER_PRESETS.playful(copies.en, "en");
    const before = structuredClone(page);
    changeLanguage(page, "pt-BR", copies);
    expect(page).toEqual(before);
  });
});

// Keys plus their values, so assertions can still match the interpolated numbers.
const tStub: Translate = (key, values) => `${key} ${JSON.stringify(values ?? {})}`;

describe("validateConfig", () => {
  it("passes every preset", () => {
    for (const t of careerTemplates) expect(validateConfig(CAREER_PRESETS[t](), tStub)).toEqual({});
  });

  it("keys issues by field path and groups them by section", () => {
    const c = CAREER_PRESETS.minimal();
    c.footer.socials = [{ platform: "x", url: "x.com/acme" }];
    c.faq.items = [{ q: "q", a: "a".repeat(2001) }];
    const errors = validateConfig(c, tStub);
    expect(errors["footer.socials.0.url"]).toMatch(/http/);
    expect(errors["faq.items.0.a"]).toMatch(/2000/);
    expect(errorsBySection(errors)).toEqual({ footer: 1, sections: 1 });
  });
});

describe("contrast guard", () => {
  it("trusts readable ink on the accent (every template now uses readableInk)", () => {
    const ids = accentContrastWarnings(CAREER_PRESETS.minimal(), "#777777", { checkBackground: false }, tStub);
    expect(ids).toEqual([]);
  });

  it("readableShade darkens until white text passes", () => {
    const shade = readableShade("#B8F04A", "#ffffff", 4.5)!;
    expect(contrastRatio("#ffffff", shade)).toBeGreaterThanOrEqual(4.5);
  });

  it("flags a light accent against a light background", () => {
    const ids = accentContrastWarnings(CAREER_PRESETS.minimal(), "#B8F04A", undefined, tStub).map((w) => w.id);
    expect(ids).toContain("accent-on-background");
  });

  it("stays quiet for a dark accent on a light page", () => {
    expect(accentContrastWarnings(CAREER_PRESETS.minimal(), "#1f2937", undefined, tStub)).toEqual([]);
  });

  it("readableShade lightens against a dark background", () => {
    const shade = readableShade("#333333", "#0b0b0c", 3)!;
    expect(contrastRatio(shade, "#0b0b0c")).toBeGreaterThanOrEqual(3);
  });
});

describe("template capabilities", () => {
  it("covers every template", () => {
    for (const t of careerTemplates) expect(TEMPLATE_CAPABILITIES[t]).toBeDefined();
  });
});
