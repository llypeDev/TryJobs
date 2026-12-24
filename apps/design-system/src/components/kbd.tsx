import { Fragment } from "react";

import { cn } from "@/lib/utils";

/** The keys of a shortcut, as they are written on the keyboard. */
export function Kbd({ keys, className }: { keys: string[]; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-caption text-soft-ink", className)}>
      {keys.map((key, index) => (
        <Fragment key={key}>
          {index > 0 ? <span className="sr-only">mais</span> : null}
          <kbd className="font-chrome inline-grid h-5 min-w-5 place-items-center rounded-[6px] border border-mist-border bg-card-inset px-1.5 text-micro text-near-ink">{key}</kbd>
        </Fragment>
      ))}
    </span>
  );
}
