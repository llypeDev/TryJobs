import { Search } from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { searchIcons, type IconEntry } from "./icon-catalog";
import { Panel } from "./ui";

function Tile({ entry, copied, onCopy }: { entry: IconEntry; copied: boolean; onCopy: () => void }) {
  return (
    <button
      type="button"
      onClick={onCopy}
      className={cn(
        "flex min-w-0 items-center gap-3 rounded-[var(--radius-inner)] border border-hairline p-3 text-left outline-none transition-colors duration-150 hover:bg-card-inset focus-visible:ring-[3px] focus-visible:ring-ring/50",
        copied && "bg-lime-wash hover:bg-lime-wash",
      )}
    >
      <entry.icon aria-hidden className="size-5 shrink-0" strokeWidth={1.8} />
      <span className="min-w-0">
        <span className="block text-small font-medium text-near-ink">{entry.meaning}</span>
        <span className={cn("block font-mono text-caption break-all", copied ? "text-near-ink" : "text-soft-ink")}>{copied ? "Copiado" : entry.name}</span>
      </span>
    </button>
  );
}

export function IconSearch() {
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState("");
  const groups = searchIcons(useDeferredValue(query));
  const total = groups.reduce((sum, [, entries]) => sum + entries.length, 0);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <Panel className="grid gap-5">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-soft-ink" />
        <Input type="search" aria-label="Buscar ícone" placeholder="O que ele representa? Ex.: excluir, currículo" className="pl-9" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <p aria-live="polite" className="text-small text-soft-ink">{total === 1 ? "1 ícone" : `${total} ícones`}. Clique para copiar a importação.</p>
      {groups.map(([group, entries]) => (
        <section key={group} aria-label={group} className="grid gap-3">
          <p className="text-small font-medium text-soft-ink">{group}</p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2">
            {entries.map((entry) => (
              <Tile
                key={entry.name}
                entry={entry}
                copied={copied === entry.name}
                onCopy={() => void navigator.clipboard?.writeText(`import { ${entry.name} } from "lucide-react";`).then(() => setCopied(entry.name)).catch(() => undefined)}
              />
            ))}
          </div>
        </section>
      ))}
      {total === 0 ? <EmptyState icon={Search} title="Nenhum ícone com esse sentido" description="Procure na Lucide e, se usar um novo, inclua-o nesta lista com o que ele representa." /> : null}
    </Panel>
  );
}
