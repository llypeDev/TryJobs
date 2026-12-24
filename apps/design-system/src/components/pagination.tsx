"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { pageWindow } from "./page-window";

/** Pages of a long list. On a phone only the arrows and "3 de 12" stay. */
export function Pagination({
  page,
  pageCount,
  onPageChange,
  label = "Páginas",
  className,
}: {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  label?: string;
  className?: string;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label={label} className={cn("flex items-center gap-1", className)}>
      <Button variant="ghost" size="icon" aria-label="Página anterior" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        <ChevronLeft />
      </Button>
      <span aria-live="polite" className="px-2 text-small text-soft-ink tabular-nums sm:sr-only">
        Página {page} de {pageCount}
      </span>
      <ul className="hidden items-center gap-1 sm:flex">
        {pageWindow(page, pageCount).map((number, index) => (
          <li key={number ?? `skip-${index}`}>
            {number === null ? (
              <span aria-hidden className="grid size-9 place-items-center text-soft-ink">
                …
              </span>
            ) : (
              <button
                type="button"
                aria-label={`Página ${number}`}
                aria-current={number === page ? "page" : undefined}
                onClick={() => onPageChange(number)}
                className={cn(
                  "grid h-9 min-w-9 place-items-center rounded-[var(--radius-btn)] px-2 text-small font-medium tabular-nums outline-none transition-colors duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  number === page ? "bg-near-ink text-pure-snow" : "text-soft-ink hover:bg-row-wash hover:text-near-ink",
                )}
              >
                {number}
              </button>
            )}
          </li>
        ))}
      </ul>
      <Button variant="ghost" size="icon" aria-label="Próxima página" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
        <ChevronRight />
      </Button>
    </nav>
  );
}
