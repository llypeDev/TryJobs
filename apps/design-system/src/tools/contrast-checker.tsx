import { Check, X } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import tokens from "../../generated/tokens/tokens.json";
import { contrast, parseHex } from "./color";
import { Panel } from "./ui";

const colors = tokens.filter((token) => token.category === "color" && /^#[0-9a-f]{6}$/i.test(token.light) && /^#[0-9a-f]{6}$/i.test(token.dark));
const inks = colors.filter((token) => token.group === "ink" || (token.group === "status" && token.name !== "status-quiet") || token.name === "chartreuse-ink" || token.name === "sage-ink-c");
const THEMES = [{ key: "light", name: "Claro" }, { key: "dark", name: "Escuro" }] as const;
type ThemeKey = (typeof THEMES)[number]["key"];

/** A token name or a hexadecimal color, as people have one or the other at hand. */
function read(text: string, theme: ThemeKey): string | null {
  const token = colors.find((candidate) => candidate.name === text.trim().replace(/^var\(--(.+)\)$/, "$1").replace(/^--/, ""));
  return token ? token[theme] : parseHex(text);
}

const ratioText = (ratio: number) => (Math.floor(ratio * 100) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 });

function Result({ label, passes }: { label: string; passes: boolean }) {
  const Icon = passes ? Check : X;
  return (
    <li className="flex items-center gap-2 text-small text-near-ink">
      <Icon aria-hidden className={passes ? "size-4 text-success-olive" : "size-4 text-danger-ink"} />
      {label}: {passes ? "passa" : "não passa"}
    </li>
  );
}

export function ContrastChecker() {
  const [text, setText] = useState("soft-ink");
  const [surface, setSurface] = useState("card-inset");
  const bad = { text: !read(text, "light"), surface: !read(surface, "light") };

  const field = (id: string, label: string, value: string, set: (value: string) => void, invalid: boolean) => (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} list="contraste-tokens" value={value} spellCheck={false} autoComplete="off" aria-invalid={invalid} aria-describedby={invalid ? `${id}-erro` : undefined} onChange={(event) => set(event.target.value)} />
      {invalid ? <p id={`${id}-erro`} className="text-small text-danger-ink">Use o nome de um token ou uma cor como #1d4ed8.</p> : null}
    </div>
  );

  return (
    <Panel className="grid gap-5">
      <datalist id="contraste-tokens">{colors.map((token) => <option key={token.name} value={token.name}>{token.description}</option>)}</datalist>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("contraste-texto", "Cor do texto ou do ícone", text, setText, bad.text)}
        {field("contraste-fundo", "Cor do fundo", surface, setSurface, bad.surface)}
      </div>
      {bad.text || bad.surface ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          {THEMES.map(({ key, name }) => {
            const ink = read(text, key)!;
            const back = read(surface, key)!;
            const ratio = contrast(ink, back);
            const options = inks.filter((token) => token.name !== text && contrast(token[key], back) >= 4.5).slice(0, 4);
            return (
              <section key={key} aria-label={`Tema ${name.toLowerCase()}`} className="overflow-hidden rounded-[var(--radius-inner)] border border-hairline">
                {/* The real colors, readable or not: showing that is the point. */}
                <div aria-hidden data-contrast-sample className="grid h-28 content-center gap-1 px-4" style={{ background: back, color: ink }}>
                  <span className="text-title font-semibold">Analista de dados</span>
                  <span className="text-body">Vaga aberta há oito dias</span>
                </div>
                <div className="grid gap-3 border-t border-hairline p-4">
                  <p className="flex items-baseline justify-between"><span className="text-small text-soft-ink">{name}</span><strong className="text-heading font-semibold tabular-nums">{ratioText(ratio)}</strong></p>
                  <ul className="grid gap-1.5">
                    <Result label="Texto (4,5)" passes={ratio >= 4.5} />
                    <Result label="Título de 24 px ou mais (3)" passes={ratio >= 3} />
                    <Result label="Ícone e borda de campo (3)" passes={ratio >= 3} />
                  </ul>
                  {ratio >= 4.5 ? null : <p className="text-small text-soft-ink">Neste fundo, use {options.length > 0 ? options.map((token) => token.name).join(", ") : "outro fundo: nenhum texto do sistema passa aqui"}.</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
