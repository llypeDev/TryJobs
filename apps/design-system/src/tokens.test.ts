import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { duration, easing, spring } from "../../web/src/lib/motion";

import { loadTokens, toCss, toMotion, toScss, toTailwind } from "../scripts/build-tokens.mjs";
import { contrast } from "./tools/color";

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
  it.each(tokens.filter((token) => token.category !== "spring").map((token) => [token.name, token] as const))("%s matches the product", (name, token) => {
    expect(token.light).toBe(resolve(cssName(name), light));
    expect(token.dark).toBe(resolve(cssName(name), dark));
  });

  it("has the springs, times and curves of the product's motion library", () => {
    const springs = Object.fromEntries(tokens.filter((token) => token.spring && !token.name.endsWith("-duration")).map((token) => [token.name.replace("spring-", ""), token.spring]));
    expect(springs).toEqual(Object.fromEntries(Object.entries(spring).map(([name, { type: _type, ...physics }]) => [name, { mass: 1, ...physics }])));
    const value = (name: string) => tokens.find((token) => token.name === name)!.light;
    for (const [name, seconds] of Object.entries(duration)) expect(value(`motion-${name}`)).toBe(`${seconds * 1000}ms`);
    expect(value("ease-out")).toBe(`cubic-bezier(${easing.easeOut.join(", ")})`);
    expect(value("ease-in-out")).toBe(`cubic-bezier(${easing.easeInOut.join(", ")})`);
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

  it("gives the Tailwind file every name it uses", () => {
    const output = toCss(tokens) + toTailwind(tokens);
    const defined = new Set([...output.matchAll(/^\s*--([\w-]+):/gm)].map(([, name]) => name));
    const used = new Set([...output.matchAll(/var\(--([\w-]+)\)/g)].map(([, name]) => name));
    expect([...used].filter((name) => !defined.has(name))).toEqual([]);
    for (const name of ["primary", "muted-foreground", "border", "input", "ring", "popover", "destructive"]) expect(output).toContain(`--color-${name}: var(--${name});`);
  });

  it("writes animations that stop under reduced motion", () => {
    const output = toMotion();
    const names = new Set([...output.matchAll(/@keyframes ([\w-]+)/g)].map(([, name]) => name));
    const used = [...output.matchAll(/animation:\s*([\w-]+)/g)].map(([, name]) => name).filter((name) => name !== "none");
    expect(used.length).toBeGreaterThan(5);
    expect(used.filter((name) => !names.has(name))).toEqual([]);
    expect(output.trimEnd().split("@media (prefers-reduced-motion: reduce)").at(-1)).toContain("animation-duration: 1ms !important");
  });
});

describe("contrast promised in the pages", () => {
  const value = (name: string, theme: "light" | "dark") => tokens.find((token) => token.name === name)![theme];
  const pairs = [
    ["near-ink", "warm-paper"],
    ["soft-ink", "warm-paper"],
    ["soft-ink", "pure-snow"],
    ["soft-ink", "card-inset"],
    ["faint-ink", "warm-paper"],
    ["faint-ink", "pure-snow"],
    ["faint-ink", "card-inset"],
    ["primary-foreground", "near-ink"],
    ["chartreuse-ink", "chartreuse-signal"],
    ["sage-ink-c", "sage-wash"],
    ["success-olive", "sage-wash"],
    ["status-quiet-ink", "status-quiet"],
    ...(["success-olive", "warning-clay", "danger-rust"] as const).flatMap((tone) => (["warm-paper", "pure-snow", "card-inset"] as const).map((surface) => [tone, surface] as const)),
  ] as const;

  it.each(pairs.flatMap(([text, surface]) => (["light", "dark"] as const).map((theme) => [text, surface, theme] as const)))(
    "%s on %s is at least 4.5 in the %s theme",
    (text, surface, theme) => {
      expect(contrast(value(text, theme), value(surface, theme))).toBeGreaterThanOrEqual(4.5);
    },
  );

  /** A color at 10% over a surface, the background of the status labels. */
  function tint(color: string, surface: string) {
    const channel = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
    return `#${[1, 3, 5].map((at) => Math.round(channel(color, at) * 0.1 + channel(surface, at) * 0.9).toString(16).padStart(2, "0")).join("")}`;
  }

  it.each((["success-olive", "warning-clay", "danger-rust"] as const).flatMap((tone) => (["warm-paper", "pure-snow", "card-inset"] as const).flatMap((surface) => (["light", "dark"] as const).map((theme) => [tone, surface, theme] as const))))(
    "%s on its own tint over %s is at least 4.5 in the %s theme",
    (tone, surface, theme) => {
      expect(contrast(value(tone, theme), tint(value(tone, theme), value(surface, theme)))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("white is at least 4.5 on the destructive button", () => {
    expect(contrast("#ffffff", value("danger-rust", "light"))).toBeGreaterThanOrEqual(4.5);
  });
});
