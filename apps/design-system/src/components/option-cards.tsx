"use client";

import { Check } from "lucide-react";
import { RadioGroup } from "radix-ui";
import type { ComponentType, ReactNode } from "react";

import { IconTile } from "@/components/ui/icon-tile";
import { cn } from "@/lib/utils";

export type OptionCard<T extends string> = {
  value: T;
  title: string;
  description?: ReactNode;
  icon?: ComponentType<{ className?: string; strokeWidth?: number }>;
  disabled?: boolean;
};

/**
 * One choice among a few that need explaining. For short labels use the
 * segmented control; for long lists, a select. The arrow keys move the choice.
 */
export function OptionCards<T extends string>({
  label,
  options,
  value,
  onValueChange,
  className,
}: {
  /** The question, read before the options. */
  label: string;
  options: ReadonlyArray<OptionCard<T>>;
  value: T | undefined;
  onValueChange: (value: T) => void;
  className?: string;
}) {
  return (
    <RadioGroup.Root aria-label={label} value={value ?? ""} onValueChange={(next) => onValueChange(next as T)} className={cn("grid gap-3 sm:grid-cols-2", className)}>
      {options.map((option) => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          className="group flex items-start gap-3 rounded-[var(--radius-inner)] border border-mist-border bg-pure-snow p-4 text-left outline-none transition-[background-color,border-color,box-shadow] duration-150 hover:bg-card-inset focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-[state=checked]:border-near-ink data-[state=checked]:bg-lime-wash data-[state=checked]:shadow-[inset_0_0_0_1px_var(--near-ink)]"
        >
          {option.icon ? <IconTile icon={option.icon} /> : null}
          <span className="min-w-0 flex-1">
            <span className="block text-body font-medium text-near-ink">{option.title}</span>
            {option.description ? <span className="mt-0.5 block text-small text-soft-ink group-data-[state=checked]:text-near-ink">{option.description}</span> : null}
          </span>
          <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full border border-mist-border bg-pure-snow group-data-[state=checked]:border-near-ink group-data-[state=checked]:bg-near-ink">
            <RadioGroup.Indicator className="motion-pop text-pure-snow">
              <Check className="size-3" strokeWidth={3} />
            </RadioGroup.Indicator>
          </span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
