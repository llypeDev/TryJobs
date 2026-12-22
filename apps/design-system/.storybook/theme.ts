import { create } from "storybook/theming";

import tokens from "../generated/tokens/tokens.json";

const font = '"Instrument Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** The site wears the design system it documents: every color is a token. */
function themeFor(mode: "light" | "dark", colorSecondary?: string) {
  const color = (name: string) => {
    const token = tokens.find((entry) => entry.name === name);
    if (!token) throw new Error(`Unknown token: ${name}`);
    return token[mode];
  };
  return create({
    base: mode,
    brandTitle: "TryJobs Design System",
    brandUrl: "/",
    brandTarget: "_self",
    brandImage: mode === "light" ? "./logo-light.svg" : "./logo-dark.svg",
    fontBase: font,
    fontCode: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
    colorPrimary: color("near-ink"),
    // Links and the current page.
    colorSecondary: colorSecondary ?? (mode === "light" ? color("sage-ink-c") : color("chartreuse-signal")),
    appBg: color("warm-paper"),
    appContentBg: color("pure-snow"),
    appPreviewBg: color("pure-snow"),
    appBorderColor: color("hairline-c"),
    appBorderRadius: 12,
    textColor: color("near-ink"),
    textInverseColor: color("pure-snow"),
    textMutedColor: color("soft-ink"),
    barBg: color("pure-snow"),
    barTextColor: color("soft-ink"),
    barHoverColor: color("near-ink"),
    barSelectedColor: color("near-ink"),
    inputBg: color("pure-snow"),
    inputBorder: color("mist-border"),
    inputTextColor: color("near-ink"),
    inputBorderRadius: 10,
    buttonBg: color("card-inset"),
    buttonBorder: color("mist-border"),
  });
}

export const lightTheme = themeFor("light");
export const darkTheme = themeFor("dark");

/** The sidebar writes the current page in white, so its background stays deep. */
export const darkSidebarTheme = themeFor("dark", tokens.find((token) => token.name === "success-olive")!.light);
