"use client";

import { Slider as SliderPrimitive } from "radix-ui";
import { useId } from "react";

import { cn } from "@/lib/utils";

/**
 * A number where the position matters more than the exact figure. The figure is
 * written anyway. For an exact amount, use a text field.
 */
export function Slider({
  label,
  value,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  format = String,
  disabled,
  className,
}: {
  label: string;
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** How the figure is written, such as `(km) => `${km} km``. */
  format?: (value: number) => string;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("grid gap-3", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span id={id} className="text-small font-medium text-near-ink">
          {label}
        </span>
        <output className="text-small text-soft-ink tabular-nums">{format(value)}</output>
      </div>
      <SliderPrimitive.Root
        value={[value]}
        onValueChange={([next]) => onValueChange(next)}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        className="relative flex h-5 w-full touch-none items-center select-none data-[disabled]:opacity-50"
      >
        <SliderPrimitive.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-mist-border">
          <SliderPrimitive.Range className="absolute h-full rounded-full bg-near-ink" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-labelledby={id}
          aria-valuetext={format(value)}
          className="block size-5 cursor-grab rounded-full border-[1.5px] border-near-ink bg-pure-snow outline-none transition-transform duration-150 ease-out not-data-[disabled]:hover:scale-110 focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-95 active:cursor-grabbing"
        />
      </SliderPrimitive.Root>
    </div>
  );
}
