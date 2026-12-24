/**
 * Publishes the components as a shadcn registry, so another React system can
 * install them with `npx shadcn add @tryjobs/button`. Output goes to
 * `generated/registry` (not committed) and the site serves it at
 * `/design-system/r/`.
 *
 * One file is one item. Its imports become the item's dependencies, read from
 * the source, so nothing has to be listed by hand. A component that needs a part
 * of TryJobs itself (the database, a feature, the upload API) is left out.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { loadTokens } from "./build-tokens.mjs";
import { readBase, readMotion, readTheme } from "./product-css.mjs";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webSrc = path.resolve(appDir, "../web/src");
export const registryDir = path.join(appDir, "generated", "registry");
export const NAMESPACE = "@tryjobs";

const read = (file) => readFileSync(file, "utf8").replace(/\r/g, "");
const json = (file) => JSON.parse(read(file));
const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

/** Where each folder goes in the other system, and what kind of item it is. */
const FOLDERS = [
  { dir: path.join(webSrc, "components/ui"), alias: "@/components/ui", target: "@ui", type: "registry:ui", prefix: "" },
  { dir: path.join(webSrc, "components/ui/icons"), alias: "@/components/ui/icons", target: "@ui/icons", type: "registry:ui", prefix: "icon-" },
  { dir: path.join(webSrc, "components"), alias: "@/components", target: "@components", type: "registry:component", prefix: "" },
  { dir: path.join(appDir, "src/components"), alias: "@/components/ui", target: "@ui", type: "registry:ui", prefix: "" },
  { dir: path.join(appDir, "src/motion"), alias: "@/components/motion", target: "@components/motion", type: "registry:component", prefix: "motion-" },
  { dir: path.join(webSrc, "lib"), alias: "@/lib", target: "@lib", type: "registry:lib", prefix: "lib-" },
  { dir: path.join(webSrc, "hooks"), alias: "@/hooks", target: "@hooks", type: "registry:hook", prefix: "" },
];

const isSource = (file) => /\.tsx?$/.test(file) && !/\.(test|stories|d)\.tsx?$/.test(file);
const folderOf = (file) => FOLDERS.find(({ dir }) => path.dirname(file) === dir);

function itemName(file) {
  const base = kebab(path.basename(file).replace(/\.tsx?$/, ""));
  // shadcn's own components import `@/lib/utils`; keep the name they expect.
  return base === "utils" ? "utils" : `${folderOf(file).prefix}${base}`;
}

function resolveLocal(specifier, from) {
  const base = specifier.startsWith("@/") ? path.join(webSrc, specifier.slice(2)) : path.resolve(path.dirname(from), specifier);
  return [`${base}.tsx`, `${base}.ts`, path.join(base, "index.ts"), path.join(base, "index.tsx")].find(existsSync);
}

/** Next.js and its translations have a plain React equivalent. */
function withoutNext(source) {
  let code = source.replace(/(["'])next-intl\1/g, '"use-intl"').replace(/^import type \{ Route \} from ["']next["'];?\n/m, "type Route = string;\n");
  if (/^import Link from ["']next\/link["'];?\n/m.test(code)) {
    code = code.replace(/^import Link from ["']next\/link["'];?\n/m, "");
    const lastImport = [...code.matchAll(/^(?:import [^;]*?from ["'][^"']+["'];?|import ["'][^"']+["'];?)$/gm)].at(-1);
    const end = lastImport.index + lastImport[0].length;
    code = `${code.slice(0, end)}\n\n// Troque pelo link do seu roteador. No Next.js, é o Link de next/link.\nconst Link = "a";${code.slice(end)}`;
  }
  return code;
}

const packages = { ...json(path.resolve(appDir, "package.json")).devDependencies, ...json(path.resolve(webSrc, "../package.json")).dependencies };
const versionOf = (name) => (name === "use-intl" ? packages["next-intl"] : packages[name]);
const packageName = (specifier) => specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
/** Part of any React project. */
const ASSUMED = new Set(["react", "react-dom"]);

function analyze(file) {
  const code = withoutNext(read(file));
  const local = [];
  const npm = new Set();
  const missing = [];
  const rewritten = code.replace(/((?:from|import)\s*\(?\s*)(["'])([^"']+)\2/g, (whole, lead, quote, specifier) => {
    if (specifier.startsWith("@/") || specifier.startsWith(".")) {
      const resolved = resolveLocal(specifier, file);
      if (!resolved || !folderOf(resolved)) {
        missing.push(specifier);
        return whole;
      }
      local.push(resolved);
      return `${lead}"${folderOf(resolved).alias}/${path.basename(resolved).replace(/\.tsx?$/, "")}"`;
    }
    const name = packageName(specifier);
    if (ASSUMED.has(name)) return whole;
    if (name === "next" || !versionOf(name) || versionOf(name).startsWith("workspace:")) missing.push(specifier);
    else npm.add(`${name}@${versionOf(name)}`);
    return whole;
  });
  return { file, code: rewritten, local: [...new Set(local)], npm: [...npm], missing };
}

/** Title, group and description of the page that documents a component. */
function documentation() {
  const storiesDir = path.join(appDir, "src/stories");
  const found = new Map();
  for (const name of readdirSync(storiesDir).filter((file) => file.endsWith(".stories.tsx"))) {
    const source = read(path.join(storiesDir, name));
    const [, title] = source.match(/title: "([^"]+)"/) ?? [];
    const [, description] = source.match(/description: \{\s*component:\s*"([^"]+)"/) ?? [];
    const [, main] = source.match(/\n {2}component: (\w+)/) ?? [];
    const [, parts = ""] = source.match(/\n {2}subcomponents: \{([^}]+)\}/) ?? [];
    const shown = [main, ...parts.split(",")].map((part) => part?.trim()).filter(Boolean);
    for (const [, names, from] of source.matchAll(/import \{([^}]+)\} from "([^"]+)"/g)) {
      if (!from.startsWith("@/") && !from.startsWith("../")) continue;
      const file = resolveLocal(from, path.join(storiesDir, name));
      const documented = names.split(",").some((part) => shown.includes(part.trim()));
      // "Componentes/Campos/Seleção" is in Campos; "Movimento/Entrada", in Movimento.
      if (file && documented) found.set(file, { title: title.split("/").at(-1), category: title.split("/").at(-2), description });
    }
  }
  return found;
}

function toObject(nodes) {
  const result = {};
  for (const node of nodes) {
    if (node.type === "decl") {
      result[node.prop] = `${node.value}${node.important ? " !important" : ""}`;
      continue;
    }
    if (node.type === "comment") continue;
    const key = (node.type === "atrule" ? `@${node.name} ${node.params}` : node.selector).replace(/\s+/g, " ").trim();
    result[key] = { ...result[key], ...toObject(node.nodes ?? []) };
  }
  return result;
}

export async function themeItem() {
  const tokens = await loadTokens();
  const names = readTheme(tokens.map((token) => token.name));
  const tokenVars = (theme) => Object.fromEntries(tokens.filter((token) => theme === "light" || token.dark !== token.light).map((token) => [token.name, token[theme]]));
  return {
    name: "tema",
    type: "registry:style",
    title: "Tema",
    description: "Cores dos dois temas, tipografia, raios, tempos e animações do TryJobs, com as classes do Tailwind.",
    dependencies: [`@fontsource-variable/instrument-sans`, `@fontsource-variable/geist-mono`],
    devDependencies: [`tw-animate-css@${json(path.resolve(webSrc, "../package.json")).devDependencies["tw-animate-css"]}`],
    cssVars: {
      theme: names.theme,
      light: { "font-instrument": '"Instrument Sans Variable"', "font-geist-mono": '"Geist Mono Variable"', ...tokenVars("light"), ...names.light },
      dark: { ...tokenVars("dark"), ...names.dark },
    },
    css: {
      '@import "tw-animate-css"': {},
      '@import "@fontsource-variable/instrument-sans"': {},
      '@import "@fontsource-variable/geist-mono"': {},
      "@layer base": {
        ...toObject(readBase()),
        body: { "min-height": "100vh", background: "var(--background)", color: "var(--foreground)", "font-family": "var(--font-sans)", "-webkit-font-smoothing": "antialiased" },
      },
      ...toObject(readMotion()),
    },
    docs: 'Coloque class="dark" no elemento html para o tema escuro.',
  };
}

function messagesItem() {
  const { ui, labels } = json(path.resolve(webSrc, "../messages/pt-BR.json"));
  return {
    name: "textos",
    type: "registry:item",
    title: "Textos em português",
    description: "Os textos que os componentes mostram, como Fechar e Cancelar.",
    dependencies: [`use-intl@${versionOf("use-intl")}`],
    files: [
      {
        path: "textos.pt-BR.json",
        type: "registry:lib",
        target: "@lib/textos.pt-BR.json",
        content: `${JSON.stringify({ ui, labels: { storageValidation: labels.storageValidation } }, null, 2)}\n`,
      },
    ],
    docs: 'Envolva o sistema com o provedor de textos:\n\nimport { IntlProvider } from "use-intl";\nimport textos from "@/lib/textos.pt-BR.json";\n\n<IntlProvider locale="pt-BR" timeZone="America/Sao_Paulo" messages={textos}>...</IntlProvider>',
  };
}

export async function loadRegistry() {
  const sources = FOLDERS.flatMap(({ dir }) => (existsSync(dir) ? readdirSync(dir).filter(isSource).map((name) => path.join(dir, name)) : []));
  const parts = new Map(sources.map((file) => [file, analyze(file)]));

  // A file is out when it, or anything it imports, needs TryJobs itself.
  const reason = (file, seen = new Set()) => {
    if (seen.has(file)) return undefined;
    seen.add(file);
    const part = parts.get(file);
    if (!part) return path.basename(file);
    return part.missing[0] ?? part.local.map((next) => reason(next, seen)).find(Boolean);
  };

  const pages = documentation();
  const offered = sources.filter((file) => /components[\\/]ui$|design-system[\\/]src[\\/](components|motion)$/.test(path.dirname(file)));
  const wanted = new Set();
  const want = (file) => {
    if (wanted.has(file)) return;
    wanted.add(file);
    parts.get(file).local.forEach(want);
  };
  const left = [];
  for (const file of offered) {
    const why = reason(file);
    if (why) left.push({ name: itemName(file), why });
    else want(file);
  }

  const items = [...wanted].map((file) => {
    const { code, local, npm } = parts.get(file);
    const { type, target } = folderOf(file);
    const page = pages.get(file);
    const needsText = /from "use-intl"/.test(code);
    return {
      name: itemName(file),
      type,
      title: page?.title ?? path.basename(file).replace(/\.tsx?$/, ""),
      description: page?.description ?? "Usado por outros componentes do TryJobs.",
      ...(page ? { categories: [page.category] } : {}),
      ...(npm.length > 0 ? { dependencies: npm } : {}),
      registryDependencies: [...(type === "registry:lib" || type === "registry:hook" ? [] : ["tema"]), ...(needsText ? ["textos"] : []), ...local.map(itemName)].map((name) => `${NAMESPACE}/${name}`),
      files: [{ path: `${target.slice(1)}/${path.basename(file)}`, type, target: `${target}/${path.basename(file)}`, content: code }],
    };
  });
  return { items: [await themeItem(), messagesItem(), ...items.sort((a, b) => a.name.localeCompare(b.name))], left };
}

export async function buildRegistry() {
  const { items, left } = await loadRegistry();
  rmSync(registryDir, { recursive: true, force: true });
  mkdirSync(registryDir, { recursive: true });
  const write = (name, content) => writeFileSync(path.join(registryDir, `${name}.json`), `${JSON.stringify(content, null, 2)}\n`);
  for (const item of items) write(item.name, { $schema: "https://ui.shadcn.com/schema/registry-item.json", ...item });
  write("registry", {
    $schema: "https://ui.shadcn.com/schema/registry.json",
    name: "tryjobs",
    homepage: "https://github.com/llypedev/TryJobs",
    items: items.map(({ files, cssVars: _vars, css: _css, docs: _docs, ...item }) => ({ ...item, ...(files ? { files: files.map(({ content: _content, ...file }) => file) } : {}) })),
  });
  return { items, left };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { items, left } = await buildRegistry();
  console.log(`${items.length} itens no catálogo; fora dele: ${left.map(({ name, why }) => `${name} (${why})`).join(", ") || "nenhum"}`);
}
