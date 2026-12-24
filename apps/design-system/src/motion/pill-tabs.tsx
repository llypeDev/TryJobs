"use client";

import { motion } from "motion/react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { useId, type ReactNode } from "react";

import { spring, useMotionSafe } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type PillTab<T extends string> = { value: T; label: string; content: ReactNode };

/** Tabs whose background slides to the chosen one, as in the TryJobs header. */
export function PillTabs<T extends string>({
  label,
  tabs,
  value,
  onValueChange,
  className,
}: {
  label: string;
  tabs: ReadonlyArray<PillTab<T>>;
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
}) {
  const { transition } = useMotionSafe();
  // Two sets of tabs on one page must not share the pill.
  const pill = useId();
  return (
    <TabsPrimitive.Root value={value} onValueChange={(next) => onValueChange(next as T)} className={className}>
      <TabsPrimitive.List aria-label={label} className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-card-inset p-1">
        {tabs.map((tab) => (
          <TabsPrimitive.Trigger
            key={tab.value}
            value={tab.value}
            className={cn(
              "relative h-8 shrink-0 rounded-full px-3.5 text-small font-medium outline-none transition-colors duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/50",
              tab.value === value ? "text-near-ink" : "text-soft-ink hover:text-near-ink",
            )}
          >
            {tab.value === value ? (
              <motion.span layoutId={pill} aria-hidden className="absolute inset-0 rounded-full bg-pure-snow shadow-[var(--shadow-card)] dark:bg-soft-kraft" transition={transition(spring.pill)} />
            ) : null}
            <span className="relative">{tab.label}</span>
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {tabs.map((tab) => (
        <TabsPrimitive.Content key={tab.value} value={tab.value} className="animate-tab-in mt-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          {tab.content}
        </TabsPrimitive.Content>
      ))}
    </TabsPrimitive.Root>
  );
}
