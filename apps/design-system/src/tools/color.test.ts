import { describe, expect, it } from "vitest";

import { loadTokens } from "../../scripts/build-tokens.mjs";
import { brandTokens, contrast, hexToOklch, oklchToHex, parseHex } from "./color";

const tokens = await loadTokens();
const value = (name: string, theme: "light" | "dark") => tokens.find((token) => token.name === name)![theme];
const snow = { light: value("pure-snow", "light"), dark: value("pure-snow", "dark") };

describe("parseHex", () => {
  it("reads the short and long forms and refuses the rest", () => {
    expect(parseHex("#Abc")).toBe("#aabbcc");
    expect(parseHex(" 1d4ed8 ")).toBe("#1d4ed8");
    expect(parseHex("azul")).toBeNull();
    expect(parseHex("#12345")).toBeNull();
  });
});

describe("contrast", () => {
  it("matches the WCAG extremes", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#777777")).toBe(1);
  });
});

describe("OKLCH", () => {
  it("returns the color it was given", () => {
    for (const { light } of tokens.filter((token) => /^#[0-9a-f]{6}$/i.test(token.light))) {
      expect(oklchToHex(hexToOklch(light))).toBe(light.toLowerCase());
    }
  });
});

describe("brandTokens", () => {
  // Bright, dark, pale, gray, black and white: the hard cases, not only nice ones.
  const brands = ["#b8f04a", "#1d4ed8", "#dc2626", "#f59e0b", "#7c3aed", "#0f766e", "#fde68a", "#808080", "#000000", "#ffffff"] as const;

  it.each(brands)("gives readable text in both themes for %s", (brand) => {
    const result = brandTokens(brand, snow);
    for (const theme of ["light", "dark"] as const) {
      expect(contrast(result["chartreuse-ink"][theme], result["chartreuse-signal"][theme])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(result["sage-ink-c"][theme], result["sage-wash"][theme])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(result["sage-ink-c"][theme], snow[theme])).toBeGreaterThanOrEqual(4.5);
      // The page's own text sits on these.
      for (const surface of ["lime-wash", "lime-glow", "sage-wash"] as const) {
        expect(contrast(value("near-ink", theme), result[surface][theme])).toBeGreaterThanOrEqual(7);
      }
    }
  });

  it("stays close to TryJobs for the TryJobs color", () => {
    const result = brandTokens("#b8f04a", snow);
    for (const [name, themes] of Object.entries(result)) {
      for (const theme of ["light", "dark"] as const) {
        expect(Math.abs(hexToOklch(themes[theme]).l - hexToOklch(value(name, theme)).l)).toBeLessThan(0.04);
      }
    }
  });
});
