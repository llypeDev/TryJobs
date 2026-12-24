/**
 * Turns the DTCG token files in `tokens/` into the formats other systems can
 * use, with Style Dictionary. Output goes to `generated/tokens` (not
 * committed): the site serves it at `/design-system/tokens/` and the token
 * tables in the pages read `tokens.json`.
 *
 * `src/tokens.test.ts` fails when a value here differs from the product's
 * `apps/web/src/app/globals.css`.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import StyleDictionary from "style-dictionary";

import { readBase, readMotion, readTheme, toText } from "./product-css.mjs";
import { springToCss } from "./spring-css.mjs";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const outputDir = path.join(appDir, "generated", "tokens");

/** `color.surface.warm-paper` -> `warm-paper`; `radius.btn` -> `radius-btn`. */
function tokenName(tokenPath) {
  return tokenPath[0] === "color" ? tokenPath.at(-1) : tokenPath.join("-");
}

/** Two tokens per spring: the curve and the time it takes to settle. */
function springTokens({ name, description, group }, physics) {
  const { duration, curve } = springToCss(physics);
  const row = { category: "spring", group, spring: physics };
  return [
    { ...row, name, description, value: curve },
    { ...row, name: `${name}-duration`, description: `Tempo da mola ${name.replace("spring-", "")}`, value: duration },
  ];
}

async function readTokens(theme) {
  const shared = ["shape", "typography", "motion"].map((name) => path.join(appDir, `tokens/${name}.json`));
  const dark = theme === "dark" ? [path.join(appDir, "tokens/color.dark.json")] : [];
  const dictionary = new StyleDictionary({
    // The dark file overrides the light one, so a token it leaves out keeps
    // its light value and its description is written only once.
    source: [path.join(appDir, "tokens/color.light.json"), ...shared, ...dark].map((file) => file.replaceAll("\\", "/")),
    log: { verbosity: "silent", warnings: "disabled" },
    hooks: {
      transforms: {
        "name/tryjobs": { type: "name", transform: (token) => tokenName(token.path) },
      },
    },
    platforms: { flat: { transforms: ["name/tryjobs"] } },
  });
  const { allTokens } = await dictionary.getPlatformTokens("flat");
  return allTokens.flatMap((token) => {
    const row = {
      name: token.name,
      category: token.path[0],
      group: token.path[0] === "color" ? token.path[1] : token.path[0],
      description: token.$description ?? "",
    };
    const physics = token.$extensions?.["tryjobs.spring"];
    return physics ? springTokens(row, physics) : [{ ...row, value: String(token.$value ?? token.value) }];
  });
}

const banner = [
  "TryJobs Design System. Gerado com Style Dictionary a partir de apps/design-system/tokens.",
  "Não edite este arquivo: mude os tokens e gere de novo.",
];

const fontFace = `/* Baixe as fontes em /design-system/fonts/ e ajuste os caminhos. */
@font-face {
  font-family: "Instrument Sans";
  src: url("/fonts/instrument-sans-latin-wght-normal.woff2") format("woff2");
  font-weight: 400 700;
  font-display: swap;
}

/* Só para código, chave e nome de token. */
@font-face {
  font-family: "Geist Mono";
  src: url("/fonts/geist-mono-wght-normal.woff2") format("woff2");
  font-weight: 100 900;
  font-display: swap;
}`;

const baseCss = `body {
  margin: 0;
  min-height: 100vh;
  color: var(--near-ink);
  background: linear-gradient(to bottom, var(--lime-glow) 0, var(--warm-paper) 300px) no-repeat var(--warm-paper);
  font: 400 var(--text-body) / var(--leading-body) "Instrument Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}

h1 {
  font-size: var(--text-page);
  line-height: var(--leading-page);
  font-weight: 600;
  letter-spacing: -0.03em;
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --motion-instant: 0ms;
    --motion-fast: 0ms;
    --motion-base: 0ms;
    --motion-slow: 0ms;
  }
}`;

export function toCss(tokens) {
  const line = (name, value) => `  --${name}: ${value};`;
  const dark = tokens.filter((token) => token.dark !== token.light);
  return [
    `/*\n${banner.map((text) => ` * ${text}`).join("\n")}\n */`,
    fontFace,
    `:root,\n.light {\n  color-scheme: light;\n${tokens.map((token) => line(token.name, token.light)).join("\n")}\n}`,
    `.dark {\n  color-scheme: dark;\n${dark.map((token) => line(token.name, token.dark)).join("\n")}\n}`,
    baseCss,
    "",
  ].join("\n\n");
}

export function toScss(tokens) {
  const head = banner.map((text) => `// ${text}`).join("\n");
  const vars = tokens.map((token) => `$${token.name}: ${token.light};`).join("\n");
  const dark = tokens
    .filter((token) => token.dark !== token.light)
    .map((token) => `$dark-${token.name}: ${token.dark};`)
    .join("\n");
  return `${head}\n\n${vars}\n\n// Tema escuro\n${dark}\n`;
}

const block = (selector, values) => `${selector} {\n${Object.entries(values).map(([name, value]) => `  --${name}: ${value};`).join("\n")}\n}`;

/**
 * Tailwind 4: `bg-near-ink`, `rounded-btn`, `text-page`, and the names the
 * components use, such as `bg-primary`. The names come from the product.
 */
export function toTailwind(tokens) {
  const names = readTheme(tokens.map((token) => token.name));
  const colors = tokens.filter((token) => token.category === "color").map((token) => [`color-${token.name}`, `var(--${token.name})`]);
  return [
    `/*\n${banner.map((text) => ` * ${text}`).join("\n")}\n * Importe depois de "tailwindcss", "tw-animate-css" e "tryjobs.css".\n */`,
    "@custom-variant dark (&:is(.dark *):not(:is(.light *)));",
    block(":root,\n.light", { "font-instrument": '"Instrument Sans"', "font-geist-mono": '"Geist Mono"', ...names.light }),
    block(".dark", names.dark),
    block("@theme inline", { ...Object.fromEntries(colors), ...names.theme }),
    `@layer base {\n${toText(readBase()).replace(/^/gm, "  ").replace(/^ +$/gm, "")}\n}`,
    "",
  ].join("\n\n");
}

/** Every animation as plain CSS classes, for any technology. */
export function toMotion() {
  const head = [...banner, 'Importe depois de "tryjobs.css". Tudo aqui para com prefers-reduced-motion.'];
  return `/*\n${head.map((text) => ` * ${text}`).join("\n")}\n */\n\n${toText(readMotion())}\n`;
}

export async function loadTokens() {
  const light = await readTokens("light");
  const dark = new Map((await readTokens("dark")).map((token) => [token.name, token.value]));
  return light.map(({ value, ...token }) => ({
    ...token,
    light: value,
    dark: dark.get(token.name) ?? value,
  }));
}

export async function buildTokens() {
  const tokens = await loadTokens();
  rmSync(outputDir, { recursive: true, force: true });
  mkdirSync(outputDir, { recursive: true });
  const write = (name, content) => writeFileSync(path.join(outputDir, name), content);
  write("tryjobs.css", toCss(tokens));
  write("tryjobs.scss", toScss(tokens));
  write("tryjobs.tailwind.css", toTailwind(tokens));
  write("tryjobs.motion.css", toMotion());
  write("tokens.json", `${JSON.stringify(tokens, null, 2)}\n`);
  // The site loads the product stylesheet, which has no springs.
  const springs = tokens.filter((token) => token.category === "spring").map((token) => [token.name, token.light]);
  writeFileSync(path.join(outputDir, "../springs.css"), `${block(":root", Object.fromEntries(springs))}\n`);
  return tokens;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tokens = await buildTokens();
  console.log(`${tokens.length} tokens em generated/tokens`);
}
