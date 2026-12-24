import { Check, Copy } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { IconSwap } from "../motion/icon-swap";

/** A tool on a page: a white card, since the page is not one. */
export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-[var(--radius-card)] border border-hairline bg-pure-snow p-5 font-sans text-body text-near-ink", className)}>{children}</div>;
}

export function CopyButton({ text, label, compact = false }: { text: string; label: string; /** Icon only. */ compact?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 1600);
    return () => clearTimeout(timer);
  }, [state]);
  const said = state === "copied" ? "Copiado" : state === "failed" ? "Não foi possível copiar. Selecione o texto." : "";
  return (
    <Button
      variant="outline"
      size={compact ? "icon-sm" : "sm"}
      aria-label={compact ? label : undefined}
      onClick={() => {
        // Missing on a page served without HTTPS.
        const copying = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"));
        copying.then(() => setState("copied")).catch(() => setState("failed"));
      }}
    >
      <IconSwap id={state === "copied" ? "copied" : "copy"}>{state === "copied" ? <Check /> : <Copy />}</IconSwap>
      {compact ? null : said || label}
      <span role="status" className="sr-only">
        {said}
      </span>
    </Button>
  );
}

/** Code to take away, with its copy button. Long lines scroll inside the box. */
export function Code({ title, code }: { title: string; code: string }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-[var(--radius-inner)] border border-hairline bg-card-inset">
      <div className="flex items-center justify-between gap-3 border-b border-hairline py-1.5 pr-1.5 pl-4">
        <p className="text-small font-medium text-near-ink">{title}</p>
        <CopyButton text={code} label={`Copiar ${title}`} compact />
      </div>
      <pre tabIndex={0} aria-label={title} className="overflow-x-auto px-4 py-3 font-mono text-caption leading-5 text-near-ink outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
        <code>{code}</code>
      </pre>
    </div>
  );
}
