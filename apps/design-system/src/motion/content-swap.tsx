"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

import { duration, easing, useMotionSafe } from "@/lib/motion";

/**
 * The skeleton gives way to the content in the same place. Draw the skeleton
 * the size of the content, so nothing below it jumps.
 */
export function ContentSwap({ loading, skeleton, children }: { loading: boolean; skeleton: ReactNode; children: ReactNode }) {
  const { transition } = useMotionSafe();
  return (
    <div aria-busy={loading} className="grid">
      <AnimatePresence initial={false}>
        <motion.div
          key={loading ? "skeleton" : "content"}
          className="min-w-0 [grid-area:1/1]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={transition({ duration: duration.base, ease: easing.easeOut })}
        >
          {loading ? skeleton : children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
