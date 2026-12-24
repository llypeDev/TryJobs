"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

import { duration, easing, spring, useMotionSafe } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * A list whose items come and go. The new one appears, the removed one fades,
 * and the others slide to their new place instead of jumping.
 */
export function AnimatedList<T>({
  label,
  items,
  getKey,
  children,
  className,
}: {
  /** Name of the list, for screen readers. */
  label: string;
  items: T[];
  /** A stable id. The index would animate the wrong item. */
  getKey: (item: T) => string;
  children: (item: T) => ReactNode;
  className?: string;
}) {
  const { reduce, transition } = useMotionSafe();
  return (
    <ul aria-label={label} className={cn("relative grid gap-2", className)}>
      <AnimatePresence initial={false} mode="popLayout">
        {items.map((item) => (
          <motion.li
            key={getKey(item)}
            layout={reduce ? false : "position"}
            initial={reduce ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
            transition={transition({ duration: duration.base, ease: easing.easeOut, layout: spring.gentle })}
          >
            {children(item)}
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}
