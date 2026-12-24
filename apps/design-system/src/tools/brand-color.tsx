import { Check } from "lucide-react";
import { useState, type CSSProperties } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import tokens from "../../generated/tokens/tokens.json";
import { brandTokens, contrast, parseHex, type Hex } from "./color";
import { Code, Panel } from "./ui";

const value = (name: string, theme: "light" | "dark") => tokens.find((token) => token.name === name)![theme];
const snow = { light: value("pure-snow", "light"), dark: value("pure-snow", "dark") };
const START: Hex = "#1d4ed8";
const EXAMPLES: { name: string; color: Hex }[] = [
  { name: "Azul", color: "#1d4ed8" },
  { name: "Laranja", color: "#f97316" },
  { name: "Verde-água", color: "#0f766e" },
  { name: "Roxo", color: "#7c3aed" },
];

/** What changes on screen, drawn with the new values in one theme. */
function Sample({ theme, name, color }: { theme: "light" | "dark"; name: string; color: (token: string) => string }) {
  const base = (token: string) => value(token, theme);
  const box: CSSProperties = { background: `linear-gradient(to bottom, ${color("lime-glow")}, ${base("warm-paper")} 90%)`, color: base("near-ink") };
  return (
    <section aria-label={`Exemplo no tema ${name}`} className="rounded-[var(--radius-inner)] border border-hairline p-4" style={box}>
      <div className="grid gap-3 rounded-[var(--radius-inner)] p-4" style={{ background: base("pure-snow") }}>
        <p className="flex items-center justify-between text-body font-medium">
          Candidaturas
          <span className="rounded-full px-2 text-caption leading-5 font-medium" style={{ background: color("chartreuse-signal"), color: color("chartreuse-ink") }}>12 novas</span>
        </p>
        <p className="rounded-[var(--radius-sm)] px-3 py-2 text-body" style={{ background: color("lime-wash") }}>Linha escolhida</p>
        <p className="w-fit rounded-full px-2.5 py-1 text-caption font-medium" style={{ background: color("sage-wash"), color: color("sage-ink-c") }}>Contratada</p>
        <span className="block h-2 overflow-hidden rounded-full" style={{ background: color("lime-wash") }}><span className="block h-full w-3/5 rounded-full" style={{ background: color("chartreuse-signal") }} /></span>
      </div>
    </section>
  );
}

export function BrandColor() {
  const [text, setText] = useState<string>(START);
  const [brand, setBrand] = useState<Hex>(START);
  const result = brandTokens(brand, snow);
  const names = Object.keys(result) as (keyof typeof result)[];
  const valid = parseHex(text) !== null;

  function change(next: string) {
    setText(next);
    const color = parseHex(next);
    // While someone types, the last good color stays on screen.
    if (color) setBrand(color);
  }

  const block = (theme: "light" | "dark") => names.map((name) => `  --${name}: ${result[name][theme]};`).join("\n");
  const faint = contrast(brand, snow.light) < 3;

  return (
    <Panel className="grid gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="marca-cor">Cor da marca</Label>
          <div className="flex gap-2">
            <input type="color" aria-label="Escolher a cor da marca" value={brand} onChange={(event) => change(event.target.value)} className="h-9 w-11 cursor-pointer rounded-[var(--radius-btn)] border border-mist-border bg-pure-snow p-1" />
            <Input id="marca-cor" className="w-32 font-mono" value={text} spellCheck={false} autoComplete="off" aria-invalid={!valid} aria-describedby={valid ? undefined : "marca-erro"} onChange={(event) => change(event.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <Button key={example.color} variant="outline" size="sm" aria-pressed={brand === example.color} onClick={() => change(example.color)}>
              <span aria-hidden className="size-3 rounded-full" style={{ background: example.color }} /> {example.name}
            </Button>
          ))}
        </div>
      </div>
      {valid ? null : <p id="marca-erro" className="text-small text-danger-ink">Escreva a cor como #1d4ed8.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Sample theme="light" name="claro" color={(name) => result[name as keyof typeof result].light} />
        <Sample theme="dark" name="escuro" color={(name) => result[name as keyof typeof result].dark} />
      </div>
      <p className="flex items-start gap-2 text-small text-soft-ink">
        <Check aria-hidden className="mt-px size-4 shrink-0 text-success-olive" />
        <span>
          Os textos sobre essas cores passam de 4,5 nos dois temas.
          {faint ? " A cor da marca é clara demais para virar texto ou ícone sobre branco: use-a só como fundo." : ""}
        </span>
      </p>
      <Code title="CSS para colar depois do tryjobs.css" code={`:root,\n.light {\n${block("light")}\n}\n\n.dark {\n${block("dark")}\n}`} />
    </Panel>
  );
}
