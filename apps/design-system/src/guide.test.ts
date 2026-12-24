import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { toId } from "storybook/internal/csf";
import { describe, expect, it } from "vitest";

import { buildGuide, pageToMarkdown } from "../scripts/build-guide.mjs";
import { loadTokens } from "../scripts/build-tokens.mjs";

function sources(directory: string, extension: string): string[] {
  const root = path.resolve(import.meta.dirname, directory);
  return readdirSync(root)
    .filter((file) => file.endsWith(extension))
    .map((file) => readFileSync(path.join(root, file), "utf8"));
}

const pages = sources("pages", ".mdx");
const stories = sources("stories", ".stories.tsx").filter((source) => !/title: "Testes\//.test(source));
const tokens = await loadTokens();

describe("page links", () => {
  it("point to pages that exist", () => {
    const titles = [
      ...pages.map((source) => source.match(/<Meta title="([^"]+)"/)![1]),
      ...stories.map((source) => source.match(/title: "([^"]+)"/)![1]),
    ];
    const ids = titles.map((title) => toId(title, "Guia"));
    const links = pages.flatMap((source) => [...source.matchAll(/\(\?path=\/docs\/([^)]+)\)/g)].map(([, id]) => id));
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter((id) => !ids.includes(id))).toEqual([]);
  });
});

describe("token names in the pages", () => {
  it("exist", () => {
    const names = new Set(tokens.map((token) => token.name));
    const used = [...pages, ...stories].flatMap((source) =>
      [...source.matchAll(/`((?:warm|pure|card|row|soft|hairline|mist|near|faint|quiet|chartreuse|lime|sage|success|warning|danger|status|radius|shadow|text|motion|spring)-[a-z-]+)`/g)].map(([, name]) => name),
    );
    // Tailwind classes named in the text, not tokens.
    const classes = new Set(["text-soft-ink", "motion-shake", "motion-pop", "motion-highlight"]);
    expect([...new Set(used)].filter((name) => !names.has(name) && !classes.has(name))).toEqual([]);
  });
});

describe("Markdown guide", () => {
  const guide = buildGuide(tokens);
  const text = guide.replace(/^```[\s\S]*?^```$/gm, "");

  it("has no JSX, imports or site links left", () => {
    expect(text).not.toMatch(/^<|^import |\?path=/m);
  });

  it("carries every token and every component", () => {
    for (const token of tokens.filter((candidate) => candidate.category !== "leading" && candidate.category !== "page" && candidate.category !== "spacing")) {
      expect(text).toContain(`\`--${token.name}\``);
    }
    for (const source of stories) {
      expect(text).toContain(`**${source.match(/title: "[^"]*\/([^"/]+)"/)![1]}.**`);
    }
  });

  it("ends with the checklist", () => {
    expect(guide.lastIndexOf("\n## ")).toBe(guide.indexOf("\n## Conferência"));
  });

  it("refuses a block it cannot write as Markdown", () => {
    expect(() => pageToMarkdown("<Unknown />", tokens)).toThrow(/no rule/);
  });
});
