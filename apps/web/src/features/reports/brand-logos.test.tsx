import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import en from "../../../messages/en.json";

import { SourceLogo } from "./brand-logos";

const render = (source: string) => renderToStaticMarkup(<SourceLogo source={source} />);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** The dark theme's card color, from the stylesheet. */
function darkCard(): string {
  const css = readFileSync(fileURLToPath(new URL("../../app/globals.css", import.meta.url)), "utf8");
  const colors = [...css.matchAll(/--pure-snow:\s*(#[0-9a-f]{6})/gi)].map((match) => match[1]);
  return colors.reduce((darkest, color) => (luminance(color) < luminance(darkest) ? color : darkest));
}

describe("SourceLogo", () => {
  it("has an icon for every source TryJobs writes itself, not the first letter of its name", () => {
    for (const source of Object.keys(en.labels.enums.applicationSource)) {
      expect(render(source), source).toMatch(/^<(svg|img) /);
    }
  });

  it("falls back to a globe for a website and to a letter for free text", () => {
    expect(render("jobs.example.com")).toMatch(/^<svg /);
    expect(render("Feira da faculdade")).toContain(">F<");
  });

  it("draws brand marks in a color that can be seen on the dark theme's cards", () => {
    const card = darkCard();
    const brands = ["linkedin", "indeed", "glassdoor", "greenhouse", "monster", "google", "facebook", "xing", "behance"];
    for (const brand of brands) {
      const markup = render(brand);
      const color = /dark:fill-\[(#[0-9A-F]{6})\]/i.exec(markup)?.[1] ?? /fill="(#[0-9A-F]{6})"/i.exec(markup)?.[1];
      expect(color, brand).toBeDefined();
      expect(contrast(color!, card), brand).toBeGreaterThan(2.9);
    }
  });
});
