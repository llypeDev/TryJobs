import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { loadTokens, toCss, toScss, toTailwind } from "../scripts/build-tokens.mjs";

/**
 * The product reads its values from `apps/web/src/app/globals.css`; this site
 * documents and exports them. Both directions are checked, so changing one
 * without the other fails.
 */
const css = readFileSync(path.resolve(import.meta.dirname, "../../web/src/app/globals.css"), "utf8")
  .replace(/\r/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "");

function variables(selector: RegExp): Map<string, string> {
  const found = new Map<string, string>();
  for (const [, body] of css.matchAll(selector)) {
    for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
      found.set(name, value.replace(/\s+/g, " ").trim());
    }
  }
  return found;
}

const light = variables(/(?:^|\n)(?::root,\s*\.light|:root|@theme inline)\s*\{([^}]*)\}/g);
const dark = variables(/\n\.dark\s*\{([^}]*)\}/g);

function resolve(name: string, theme: Map<string, string>): string | undefined {
  const value = theme.get(name) ?? light.get(name);
  const reference = value?.match(/^var\(--([\w-]+)\)$/);
  return reference ? resolve(reference[1], theme) : value;
}

/** Colors in the stylesheet that are not part of the design system. */
const NOT_DOCUMENTED: Record<string, RegExp> = {
  "retired aliases": /^(pine-strong)$/,
  "shadcn semantics, resolved from documented tokens": /^(secondary|destructive|success|warning|info)-foreground$/,
  "one-off tints with no shared use": /^(neutral|info)-(wash|ink)$|^tag-solid$/,
  "candidate portal and public job board": /^(portal-sidebar|board)(-|$)/,
  "dashboard rail": /^sidebar(-|$)/,
};

const tokens = await loadTokens();
const cssName = (name: string) => name.replace(/^leading-(.+)$/, "text-$1--line-height");

describe("design tokens", () => {
  it.each(tokens.map((token) => [token.name, token] as const))("%s matches the product", (name, token) => {
    expect(token.light).toBe(resolve(cssName(name), light));
    expect(token.dark).toBe(resolve(cssName(name), dark));
  });

  it("documents every color the product defines", () => {
    const documented = new Set(tokens.map((token) => token.name));
    const missing = [...new Set([...light, ...dark].filter(([, value]) => /^#[0-9a-f]{3,8}$/i.test(value)).map(([name]) => name))]
      .filter((name) => !documented.has(name))
      .filter((name) => !Object.values(NOT_DOCUMENTED).some((pattern) => pattern.test(name)));
    expect(missing).toEqual([]);
  });

  it("describes every token except line heights", () => {
    const undescribed = tokens.filter((token) => token.category !== "leading" && !token.description);
    expect(undescribed.map((token) => token.name)).toEqual([]);
  });
});

describe("exported files", () => {
  it("writes both themes to the CSS file and only real differences to the dark one", () => {
    const output = toCss(tokens);
    const [, darkBlock] = output.match(/\n\.dark \{([^}]*)\}/) ?? [];
    expect(output).toContain(":root,\n.light {");
    expect(output).toContain("--near-ink: #171717;");
    expect(darkBlock).toContain("--near-ink: #f2f2f0;");
    expect(darkBlock).not.toContain("--chartreuse-signal");
    expect(darkBlock).not.toContain("--radius-");
  });

  it("writes the SCSS and Tailwind files", () => {
    expect(toScss(tokens)).toContain("$near-ink: #171717;");
    expect(toScss(tokens)).toContain("$dark-near-ink: #f2f2f0;");
    expect(toTailwind(tokens)).toContain("--color-near-ink: var(--near-ink);");
    expect(toTailwind(tokens)).toContain("--text-page--line-height: 36px;");
  });
});

/** WCAG 2 contrast ratio between two `#rrggbb` colors. */
function contrast(first: string, second: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5]
      .map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
      .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high, low] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

describe("contrast promised in the pages", () => {
  const value = (name: string, theme: "light" | "dark") => tokens.find((token) => token.name === name)![theme];
  const pairs = [
    ["near-ink", "warm-paper"],
    ["soft-ink", "warm-paper"],
    ["soft-ink", "pure-snow"],
    ["soft-ink", "card-inset"],
    ["faint-ink", "pure-snow"],
    ["primary-foreground", "near-ink"],
    ["chartreuse-ink", "chartreuse-signal"],
    ["sage-ink-c", "sage-wash"],
    ["success-olive", "sage-wash"],
    ["status-quiet-ink", "status-quiet"],
  ] as const;

  it.each(pairs.flatMap(([text, surface]) => (["light", "dark"] as const).map((theme) => [text, surface, theme] as const)))(
    "%s on %s is at least 4.5 in the %s theme",
    (text, surface, theme) => {
      expect(contrast(value(text, theme), value(surface, theme))).toBeGreaterThanOrEqual(4.5);
    },
  );
});
