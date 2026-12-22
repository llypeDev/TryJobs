/**
 * Writes the pages in `src/pages` and the component descriptions in
 * `src/stories` as one Markdown file, `generated/tokens/design-system.md`, to
 * hand to another project or to an AI assistant. It is generated so the site
 * and the file never disagree. A JSX tag without a rule below stops the build
 * instead of leaking into the file.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { loadTokens, outputDir } from "./build-tokens.mjs";

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
const pagesDir = path.join(srcDir, "pages");
const storiesDir = path.join(srcDir, "stories");

function table(head, rows) {
  return [head, head.map(() => "---"), ...rows].map((cells) => `| ${cells.join(" | ")} |`).join("\n");
}

function blocks(tokens) {
  return {
    ColorTable: ({ group }) =>
      table(
        ["Token", "Claro", "Escuro", "Uso"],
        tokens
          .filter((token) => token.category === "color" && token.group === group)
          .map((token) => [`\`--${token.name}\``, `\`${token.light}\``, `\`${token.dark}\``, token.description]),
      ),
    TypeTable: () =>
      table(
        ["Token", "Tamanho", "Linha", "Uso"],
        tokens
          .filter((token) => token.category === "text")
          .map((token) => {
            const leading = tokens.find((other) => other.name === token.name.replace("text-", "leading-"));
            return [`\`--${token.name}\``, token.light, leading.light, token.description];
          }),
      ),
    TokenTable: ({ category }) =>
      table(
        ["Token", "Valor", "Uso"],
        tokens
          .filter((token) => token.category === category)
          .map((token) => [
            `\`--${token.name}\``,
            token.dark === token.light ? `\`${token.light}\`` : `Claro: \`${token.light}\`. Escuro: \`${token.dark}\``,
            token.description,
          ]),
      ),
    DoDont: ({ certo, errado }) => `- Faça: ${certo}\n- Evite: ${errado}`,
    Downloads: () =>
      "`tryjobs.css`, `tryjobs.tailwind.css`, `tryjobs.scss`, `tokens.json` e a fonte Instrument Sans ficam no site do Design System, em **Comece aqui**, **Usar em outro sistema**.",
    Meta: () => "",
  };
}

/** One page as Markdown, one heading level down. Code blocks are left alone. */
export function pageToMarkdown(source, tokens) {
  const rules = blocks(tokens);
  return source
    .replace(/\r/g, "")
    .split(/(^```[\s\S]*?^```$)/m)
    .map((part) => {
      if (part.startsWith("```")) return part;
      return part
        .replace(/^import .*;\n/gm, "")
        .replace(/^<(\w+)([^>]*)\/>$/gm, (_, tag, attributes) => {
          if (!rules[tag]) throw new Error(`build-guide.mjs has no rule for <${tag}>`);
          return rules[tag](Object.fromEntries([...attributes.matchAll(/(\w+)="([^"]*)"/g)].map(([, key, value]) => [key, value])));
        })
        .replace(/^.*\]\(\?path=.*$/gm, "")
        .replace(/^#/gm, "##");
    })
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The text each component page opens with, in the order the site lists them. */
export function componentsToMarkdown() {
  const groups = ["Ações", "Campos", "Dados", "Janelas e menus", "Avisos", "Navegação"];
  const components = readdirSync(storiesDir)
    .filter((file) => file.endsWith(".stories.tsx"))
    .map((file) => {
      const source = readFileSync(path.join(storiesDir, file), "utf8");
      const [, group, name] = source.match(/title: "Componentes\/([^/"]+)\/([^"]+)"/) ?? [];
      const [, description] = source.match(/description: \{\s*component:\s*"([^"]+)"/) ?? [];
      if (!groups.includes(group) || !description) throw new Error(`${file} needs a known group and a description`);
      return { group, name, description };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  return [
    "## Componentes",
    ...groups.flatMap((group) => [
      `### ${group}`,
      ...components.filter((component) => component.group === group).map(({ name, description }) => `**${name}.** ${description}`),
    ]),
  ].join("\n\n");
}

export function buildGuide(tokens) {
  const pages = readdirSync(pagesDir)
    .filter((file) => file.endsWith(".mdx"))
    // The overview describes the site, not the design.
    .filter((file) => !file.startsWith("01-"))
    .sort();
  const page = (file) => pageToMarkdown(readFileSync(path.join(pagesDir, file), "utf8"), tokens);
  const isChecklist = (file) => file.startsWith("04-");
  const intro = [
    "# Design System do TryJobs",
    "",
    "Guia de visual para aplicar o mesmo desenho em qualquer sistema. Gerado a partir do site do Design System: não edite este arquivo.",
  ].join("\n");
  return `${[
    intro,
    ...pages.filter((file) => !isChecklist(file)).map(page),
    componentsToMarkdown(),
    // Last, because that is when it is used.
    ...pages.filter(isChecklist).map(page),
  ].join("\n\n")}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const guide = buildGuide(await loadTokens());
  writeFileSync(path.join(outputDir, "design-system.md"), guide);
  console.log(`design-system.md: ${guide.split("\n").length} linhas`);
}
