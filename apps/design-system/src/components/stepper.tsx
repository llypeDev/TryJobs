import { Check } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type Step = { id: string; title: string; description?: ReactNode };

/**
 * Where someone is in a task with a fixed order. The line between two steps
 * fills when the first one is done. `vertical` is for a side column and phones.
 */
export function Stepper({
  steps,
  current,
  label,
  orientation = "horizontal",
  className,
}: {
  steps: Step[];
  /** Index of the current step. Pass `steps.length` when all are done. */
  current: number;
  /** Name of the task, read before the list. */
  label: string;
  orientation?: "horizontal" | "vertical";
  className?: string;
}) {
  const vertical = orientation === "vertical";
  return (
    <ol aria-label={label} className={cn("flex", vertical ? "flex-col" : "w-full items-start", className)}>
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        const last = index === steps.length - 1;
        return (
          <li key={step.id} aria-current={active ? "step" : undefined} className={cn("relative flex min-w-0", vertical ? "gap-3 pb-6 last:pb-0" : "flex-1 flex-col items-center gap-2 px-1 text-center")}>
            {last ? null : (
              <span aria-hidden className={cn("absolute overflow-hidden bg-mist-border", vertical ? "top-8 bottom-0 left-4 w-px" : "top-4 left-[calc(50%+20px)] h-px w-[calc(100%-40px)]")}>
                <span
                  className={cn(
                    "absolute inset-0 bg-near-ink transition-transform duration-[var(--motion-slow)] ease-out",
                    vertical ? "origin-top" : "origin-left",
                    done ? "scale-100" : vertical ? "scale-y-0" : "scale-x-0",
                  )}
                />
              </span>
            )}
            <span
              className={cn(
                "relative grid size-8 shrink-0 place-items-center rounded-full border text-small font-semibold tabular-nums transition-colors duration-[var(--motion-base)]",
                done && "border-near-ink bg-near-ink text-pure-snow",
                active && "border-near-ink bg-chartreuse-signal text-chartreuse-ink",
                !done && !active && "border-mist-border bg-pure-snow text-soft-ink",
              )}
            >
              {done ? <Check aria-hidden className="motion-pop size-4" /> : index + 1}
            </span>
            <span className={cn("min-w-0", vertical && "pt-1.5")}>
              <span className={cn("block text-small font-medium", active || done ? "text-near-ink" : "text-soft-ink")}>
                {step.title}
                {done ? <span className="sr-only">, concluída</span> : null}
              </span>
              {step.description ? <span className="mt-0.5 block text-caption text-soft-ink">{step.description}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
