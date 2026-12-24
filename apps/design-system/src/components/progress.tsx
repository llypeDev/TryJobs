"use client";

import { Progress as ProgressPrimitive } from "radix-ui";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type ProgressProps = {
  /** From 0 to 100. Leave it out while the total is unknown. */
  value?: number;
  /** What is progressing. Read aloud, and shown above the bar. */
  label: string;
  className?: string;
};

const clamp = (value: number) => Math.min(100, Math.max(0, value));

/** The number stays next to the drawing: color alone never carries the value. */
export function ProgressBar({ value, label, detail, className }: ProgressProps & { /** Replaces the percentage, such as "12 de 40". */ detail?: ReactNode }) {
  const known = value === undefined ? null : clamp(value);
  return (
    <div className={cn("grid gap-2", className)}>
      <div className="flex items-baseline justify-between gap-3 text-small">
        <span className="font-medium text-near-ink">{label}</span>
        <span className="text-soft-ink tabular-nums">{detail ?? (known === null ? null : `${Math.round(known)}%`)}</span>
      </div>
      <ProgressPrimitive.Root value={known} aria-label={label} className="relative h-2 overflow-hidden rounded-full bg-lime-wash ring-1 ring-hairline ring-inset">
        <ProgressPrimitive.Indicator
          className={cn(
            "block h-full w-full origin-left rounded-full bg-chartreuse-signal",
            known === null
              ? "w-2/5 animate-[shimmer_1.4s_var(--ease-in-out)_infinite] motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-60"
              : "transition-transform duration-[var(--motion-slow)] ease-out",
          )}
          // Moved, not resized: a width would be laid out again on every step.
          style={known === null ? undefined : { transform: `translateX(-${100 - known}%)` }}
        />
      </ProgressPrimitive.Root>
    </div>
  );
}

const RADIUS = 20;
const LENGTH = 2 * Math.PI * RADIUS;

export function ProgressRing({ value = 0, label, size = 56, className }: ProgressProps & { size?: number }) {
  const known = clamp(value);
  return (
    <ProgressPrimitive.Root value={known} aria-label={label} className={cn("relative inline-grid place-items-center", className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 48 48" aria-hidden className="absolute inset-0 -rotate-90">
        <circle cx="24" cy="24" r={RADIUS} fill="none" strokeWidth="5" className="stroke-lime-wash" />
        <circle
          cx="24"
          cy="24"
          r={RADIUS}
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={LENGTH}
          strokeDashoffset={LENGTH * (1 - known / 100)}
          className={cn("stroke-chartreuse-signal transition-[stroke-dashoffset] duration-[var(--motion-slow)] ease-out", known === 0 && "opacity-0")}
        />
      </svg>
      <span className="relative text-caption font-semibold text-near-ink tabular-nums">{Math.round(known)}%</span>
    </ProgressPrimitive.Root>
  );
}
