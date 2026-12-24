"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

import { duration, easing, useMotionSafe } from "@/lib/motion";

/** Swaps one icon for another in the same place, such as copy for check. */
export function IconSwap({ id, children }: { /** Changes when the icon changes. */ id: string; children: ReactNode }) {
  const { reduce, transition } = useMotionSafe();
  const away = reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 };
  return (
    <span aria-hidden className="inline-grid place-items-center">
      <AnimatePresence initial={false}>
        <motion.span
          key={id}
          className="inline-grid place-items-center [grid-area:1/1]"
          initial={away}
          animate={{ opacity: 1, scale: 1 }}
          exit={away}
          transition={transition({ duration: duration.fast, ease: easing.easeOut })}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
