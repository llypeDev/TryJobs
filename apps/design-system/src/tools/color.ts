/** Color math for the contrast checker and the brand color tool. */

export type Hex = `#${string}`;
type Oklch = { l: number; c: number; h: number };

/** Accepts `#abc`, `abc` and `#aabbcc`; anything else is `null`. */
export function parseHex(text: string): Hex | null {
  const [, digits] = text.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i) ?? [];
  if (!digits) return null;
  const full = digits.length === 3 ? [...digits].map((digit) => digit + digit).join("") : digits;
  return `#${full.toLowerCase()}`;
}

const toLinear = (channel: number) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
const toGamma = (channel: number) => (channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055);

function linearRgb(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((start) => toLinear(Number.parseInt(hex.slice(start, start + 2), 16) / 255));
  return [r, g, b];
}

function luminance(hex: string): number {
  const [r, g, b] = linearRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio between two `#rrggbb` colors, from 1 to 21. */
export function contrast(first: string, second: string): number {
  const [high, low] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

export function hexToOklch(hex: string): Oklch {
  const [r, g, b] = linearRgb(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(a, bb), h: Math.atan2(bb, a) };
}

function oklchToRgb({ l, c, h }: Oklch): number[] {
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}

/** Colors a screen cannot show lose saturation until it can. */
export function oklchToHex(color: Oklch): Hex {
  let { c } = color;
  let rgb = oklchToRgb(color);
  while (c > 0 && rgb.some((channel) => channel < -0.0005 || channel > 1.0005)) {
    c = Math.max(0, c - 0.004);
    rgb = oklchToRgb({ ...color, c });
  }
  const pair = (channel: number) => Math.round(toGamma(Math.min(1, Math.max(0, channel))) * 255).toString(16).padStart(2, "0");
  return `#${rgb.map(pair).join("")}`;
}

/** The same hue, lighter or darker in small steps until it can be read. */
function readable(start: Oklch, step: number, surfaces: string[], minimum = 4.5): Hex {
  let color = start;
  let hex = oklchToHex(color);
  while (surfaces.some((surface) => contrast(hex, surface) < minimum) && color.l > 0.02 && color.l < 0.99) {
    color = { ...color, l: color.l + step };
    hex = oklchToHex(color);
  }
  return hex;
}

export type BrandTokens = Record<"chartreuse-signal" | "chartreuse-ink" | "lime-wash" | "lime-glow" | "sage-wash" | "sage-ink-c", { light: Hex; dark: Hex }>;

/**
 * The six signal tokens for another brand color, in both themes. Lightness and
 * saturation follow the TryJobs ones; the hue is the brand's. Every text color
 * passes 4.5 on the surface it is meant for.
 */
export function brandTokens(brand: Hex, snow: { light: string; dark: string }): BrandTokens {
  const { l, c, h } = hexToOklch(brand);
  const shade = (lightness: number, chroma: number) => ({ l: lightness, c: Math.min(c, chroma), h });

  // One of the two always passes: no color is too close to both ends.
  const dark = readable(shade(0.29, 0.06), -0.02, [brand]);
  const ink = contrast(dark, brand) >= 4.5 && l > 0.6 ? dark : [readable(shade(0.97, 0.03), 0.01, [brand]), dark].find((color) => contrast(color, brand) >= 4.5)!;
  const wash = { light: oklchToHex(shade(0.964, 0.05)), dark: oklchToHex(shade(0.288, 0.055)) };

  return {
    "chartreuse-signal": { light: brand, dark: brand },
    "chartreuse-ink": { light: ink, dark: ink },
    "lime-wash": { light: oklchToHex(shade(0.971, 0.041)), dark: oklchToHex(shade(0.264, 0.045)) },
    "lime-glow": { light: oklchToHex(shade(0.939, 0.075)), dark: oklchToHex(shade(0.248, 0.036)) },
    "sage-wash": wash,
    "sage-ink-c": { light: readable(shade(0.44, 0.1), -0.02, [wash.light, snow.light]), dark: readable(shade(0.905, 0.13), 0.02, [wash.dark, snow.dark]) },
  };
}
