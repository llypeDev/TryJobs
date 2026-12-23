import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { DEFAULT_PIPELINE_STAGES } from "@tryjobs/db/stage-kind";

import { STAGE_SWATCHES, stagePaint, stageSwatch } from "./stage-colors";

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

/** Relative luminance of a `#rrggbb` colour (WCAG 2). */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** The light and the dark value of a `--stage-*` token, in file order. */
function tokenValues(id: string) {
  return [...css.matchAll(new RegExp(`--stage-${id}:\\s*(#[0-9a-f]{6})`, "gi"))].map((m) => m[1]);
}

describe("stage colours", () => {
  it("offers the colours new jobs start with, in the same order", () => {
    expect(STAGE_SWATCHES.slice(0, DEFAULT_PIPELINE_STAGES.length).map((s) => s.value)).toEqual(
      DEFAULT_PIPELINE_STAGES.map((stage) => stage.color),
    );
  });

  it("paints a stored colour with its strong token, whatever the letter case", () => {
    expect(stagePaint("#E0F2FE")).toBe("var(--stage-sky)");
    expect(stagePaint(" #e0f2fe ")).toBe("var(--stage-sky)");
    expect(stageSwatch("#FEE2E2")?.id).toBe("rose");
  });

  it("keeps a colour from outside the palette and falls back to grey without one", () => {
    expect(stagePaint("#123456")).toBe("#123456");
    expect(stageSwatch("#123456")).toBeNull();
    expect(stagePaint(null)).toBe("var(--quiet-mist)");
    expect(stagePaint("  ")).toBe("var(--quiet-mist)");
  });

  it.each(STAGE_SWATCHES.map((swatch) => swatch.id))(
    "%s can be told apart from the page in both themes",
    (id) => {
      const [light, dark, ...rest] = tokenValues(id);
      expect(rest).toEqual([]);
      // WCAG 1.4.11: 3:1 for graphics, against a white and a near-black surface.
      expect(contrast(light, "#ffffff")).toBeGreaterThanOrEqual(3);
      expect(contrast(dark, "#1c1c1c")).toBeGreaterThanOrEqual(3);
    },
  );
});
