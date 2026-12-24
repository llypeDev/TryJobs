import { Unstyled } from "@storybook/addon-docs/blocks";
import { Check, Copy, Download, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import tokens from "../../generated/tokens/tokens.json";

/**
 * Blocks the pages use on top of Markdown. `scripts/build-guide.mjs` writes the
 * same pages as plain Markdown, so a new block here needs a rule there.
 */

type Token = (typeof tokens)[number];
export type ColorGroup = "surface" | "ink" | "signal" | "status" | "chart" | "stage" | "overlay";
export type TokenCategory = "radius" | "shadow" | "motion" | "ease" | "spring" | "page" | "spacing";

function Frame({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <Unstyled>
      <div className="my-5 overflow-x-auto rounded-[var(--radius-card)] border border-hairline bg-pure-snow font-sans">
        <table className="w-full min-w-[600px] border-collapse text-left text-body text-near-ink">
          <thead>
            <tr>
              {head.map((label) => (
                <th key={label} scope="col" className="h-10 bg-card-inset px-4 text-caption font-medium text-soft-ink first:pl-5 last:pr-5">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </Unstyled>
  );
}

const row = "border-t border-hairline [&>td]:px-4 [&>td]:py-3 [&>td]:align-middle [&>td:first-child]:pl-5 [&>td:last-child]:pr-5";

/** The token name; a click copies `var(--name)`. */
function TokenName({ name }: { name: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      title={`Copiar var(--${name})`}
      onClick={() => {
        void navigator.clipboard.writeText(`var(--${name})`).then(() => setCopied(true));
      }}
      className="group inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] font-mono text-small whitespace-nowrap text-near-ink outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      --{name}
      <Icon aria-hidden className="size-3.5 text-soft-ink opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
      <span aria-live="polite" className="sr-only">
        {copied ? "Copiado" : ""}
      </span>
    </button>
  );
}

function Swatch({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
      <span
        aria-hidden
        className="size-9 rounded-[var(--radius-btn)] shadow-[inset_0_0_0_1px_rgba(128,128,128,0.25)]"
        style={{ background: value }}
      />
      <span className="font-mono text-caption text-soft-ink">{value}</span>
    </span>
  );
}

export function ColorTable({ group }: { group: ColorGroup }) {
  return (
    <Frame head={["Token", "Claro", "Escuro", "Uso"]}>
      {tokens
        .filter((token) => token.category === "color" && token.group === group)
        .map((token) => (
          <tr key={token.name} className={row}>
            <td><TokenName name={token.name} /></td>
            <td><Swatch value={token.light} /></td>
            <td><Swatch value={token.dark} /></td>
            <td className="text-soft-ink">{token.description}</td>
          </tr>
        ))}
    </Frame>
  );
}

export function TypeTable() {
  return (
    <Frame head={["Amostra", "Token", "Tamanho / linha", "Uso"]}>
      {tokens
        .filter((token) => token.category === "text")
        .map((token) => {
          const leading = tokens.find((other) => other.name === token.name.replace("text-", "leading-"))!.light;
          const heavy = /peso 600/.test(token.description);
          return (
            <tr key={token.name} className={row}>
              <td className="whitespace-nowrap" style={{ fontSize: token.light, lineHeight: leading, fontWeight: heavy ? 600 : 400, letterSpacing: Number.parseInt(token.light) >= 28 ? "-0.03em" : undefined }}>
                Vagas abertas
              </td>
              <td><TokenName name={token.name} /></td>
              <td className="font-mono text-caption whitespace-nowrap text-soft-ink">{token.light} / {leading}</td>
              <td className="text-soft-ink">{token.description}</td>
            </tr>
          );
        })}
    </Frame>
  );
}

const moves = (category: string) => category === "motion" || category === "ease" || category === "spring";

function Preview({ token }: { token: Token }) {
  if (token.category === "radius") {
    return <span aria-hidden className="block size-12 border border-near-ink bg-card-inset" style={{ borderRadius: token.light }} />;
  }
  if (token.category === "shadow") {
    return <span aria-hidden className="block h-12 w-20 rounded-[var(--radius-inner)] bg-pure-snow" style={{ boxShadow: `var(--${token.name})` }} />;
  }
  if (moves(token.category)) {
    const timing = {
      motion: `${token.light} var(--ease-out)`,
      ease: `600ms ${token.light}`,
      spring: `var(--${token.name}-duration) var(--${token.name})`,
    }[token.category as "motion" | "ease" | "spring"];
    return (
      <span aria-hidden className="group/motion block w-32 rounded-full bg-card-inset p-1">
        <span
          className="block size-6 rounded-full bg-near-ink group-hover/motion:translate-x-24 motion-reduce:transition-none"
          style={{ transition: `translate ${timing}` }}
        />
      </span>
    );
  }
  return null;
}

/** A spring is easier to read as its numbers than as its curve. */
function physics(token: Token): ReactNode {
  if (!token.spring) return null;
  const { stiffness, damping, mass } = token.spring;
  const settles = tokens.find((other) => other.name === `${token.name}-duration`)!.light;
  return (
    <>
      <span className="block whitespace-nowrap">rigidez {stiffness}, amortecimento {damping}</span>
      <span className="mt-1 block whitespace-nowrap">peso {mass.toLocaleString("pt-BR")}, assenta em {settles.replace("ms", " ms")}</span>
    </>
  );
}

/** Any token group that is not a color or a text size. */
export function TokenTable({ category }: { category: TokenCategory }) {
  // The duration of a spring is part of the spring, not a row of its own.
  const rows = tokens.filter((token) => token.category === category && !token.name.endsWith("-duration"));
  return (
    <Frame head={[moves(category) ? "Passe o mouse" : "Amostra", "Token", "Valor", "Uso"]}>
      {rows.map((token) => (
        <tr key={token.name} className={row}>
          <td><Preview token={token} /></td>
          <td><TokenName name={token.name} /></td>
          <td className="font-mono text-caption text-soft-ink">
            {physics(token) ?? token.light}
            {token.dark === token.light ? null : <span className="mt-1 block">Escuro: {token.dark}</span>}
          </td>
          <td className="text-soft-ink">{token.description}</td>
        </tr>
      ))}
    </Frame>
  );
}

export function DoDont({ certo, errado }: { certo: string; errado: string }) {
  return (
    <Unstyled>
      <div className="my-5 grid gap-3 font-sans text-body sm:grid-cols-2">
        <div className="rounded-[var(--radius-inner)] border border-hairline bg-pure-snow p-4">
          <p className="flex items-center gap-1.5 text-small font-semibold text-success-olive">
            <Check aria-hidden className="size-4" /> Faça
          </p>
          <p className="mt-1.5 text-near-ink">{certo}</p>
        </div>
        <div className="rounded-[var(--radius-inner)] border border-hairline bg-pure-snow p-4">
          <p className="flex items-center gap-1.5 text-small font-semibold text-danger-ink">
            <X aria-hidden className="size-4" /> Evite
          </p>
          <p className="mt-1.5 text-near-ink">{errado}</p>
        </div>
      </div>
    </Unstyled>
  );
}

const files = [
  { href: "tokens/design-system.md", name: "design-system.md", use: "O guia inteiro em um arquivo, para outro projeto ou para uma IA" },
  { href: "tokens/tryjobs.css", name: "tryjobs.css", use: "Variáveis CSS dos dois temas e a base da página" },
  { href: "tokens/tryjobs.tailwind.css", name: "tryjobs.tailwind.css", use: "Classes do Tailwind 4, com os nomes que os componentes usam" },
  { href: "tokens/tryjobs.motion.css", name: "tryjobs.motion.css", use: "As animações como classes CSS, para qualquer tecnologia" },
  { href: "tokens/tryjobs.scss", name: "tryjobs.scss", use: "Variáveis para projetos em SCSS" },
  { href: "tokens/tokens.json", name: "tokens.json", use: "Nome, valor e uso de cada token, para scripts e outras ferramentas" },
  { href: "fonts/instrument-sans-latin-wght-normal.woff2", name: "instrument-sans-latin-wght-normal.woff2", use: "A fonte Instrument Sans, pesos 400 a 700" },
  { href: "fonts/geist-mono-wght-normal.woff2", name: "geist-mono-wght-normal.woff2", use: "A fonte Geist Mono, para código e nome técnico" },
];

/** Plain links: Storybook turns relative Markdown links into page navigation. */
export function Downloads() {
  return (
    <Unstyled>
      <ul className="my-5 divide-y divide-hairline rounded-[var(--radius-card)] border border-hairline bg-pure-snow font-sans">
        {files.map((file) => (
          <li key={file.name} className="flex items-center gap-4 px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-body font-medium text-near-ink">{file.name}</p>
              <p className="text-small text-soft-ink">{file.use}</p>
            </div>
            <a
              href={file.href}
              download
              aria-label={`Baixar ${file.name}`}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-btn)] border border-mist-border px-3 text-body font-medium text-near-ink outline-none transition-colors hover:bg-card-inset focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Download aria-hidden className="size-4" /> Baixar
            </a>
          </li>
        ))}
      </ul>
    </Unstyled>
  );
}
