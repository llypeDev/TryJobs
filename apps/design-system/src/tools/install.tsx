import { Search } from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";

import registry from "../../generated/registry/registry.json";
import { Code, CopyButton, Panel } from "./ui";

/** The catalog sits beside this page, so the address is right on every server. */
const catalog = () => `${new URL("r/", document.baseURI).href}{name}.json`;
const command = (name: string) => `npx shadcn@latest add @tryjobs/${name}`;
const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

type Item = { name: string; title: string; description: string; categories?: string[] };
const offered = (registry.items as Item[]).filter((item) => item.categories);
const GROUPS = ["Ações", "Campos", "Dados", "Janelas e menus", "Avisos", "Navegação", "Movimento"];

/** The two things to do once per project. */
export function InstallSetup() {
  return (
    <Panel className="grid gap-3">
      <Code title="Em components.json" code={`{\n  "registries": {\n    "@tryjobs": "${catalog()}"\n  }\n}`} />
      <Code title="No terminal, só o tema" code={command("tema")} />
    </Panel>
  );
}

export function InstallList() {
  const [query, setQuery] = useState("");
  const words = plain(query).split(/\s+/).filter(Boolean);
  const found = offered.filter((item) => words.every((word) => plain(`${item.name} ${item.title} ${item.description}`).includes(word)));
  return (
    <Panel className="grid gap-5">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-soft-ink" />
        <Input type="search" aria-label="Buscar componente" placeholder="Buscar componente ou efeito" className="pl-9" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <p aria-live="polite" className="text-small text-soft-ink">{found.length === 1 ? "1 item" : `${found.length} itens`} no catálogo</p>
      {GROUPS.map((group) => {
        const items = found.filter((item) => item.categories?.[0] === group);
        if (items.length === 0) return null;
        return (
          <section key={group} aria-label={group}>
            <p className="text-small font-medium text-soft-ink">{group}</p>
            <ul className="mt-1 divide-y divide-hairline">
              {items.map((item) => (
                <li key={item.name} className="flex items-center gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-body font-medium text-near-ink">{item.title}</p>
                    <code className="font-mono text-caption break-all text-soft-ink">{command(item.name)}</code>
                  </div>
                  <CopyButton compact text={command(item.name)} label={`Copiar o comando de ${item.title} (${item.name})`} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {found.length === 0 ? <EmptyState icon={Search} title="Nada com esse nome" description="Tente outra palavra, como janela, campo ou lista." /> : null}
    </Panel>
  );
}
