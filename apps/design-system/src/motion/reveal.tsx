"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

import { useMotionSafe } from "@/lib/motion";

type Common = { className?: string; children: ReactNode };

/** One block that just arrived: a result, an answer, a new section. */
export function Reveal({ className, children }: Common) {
  const safe = useMotionSafe();
  return (
    <motion.div className={className} variants={safe.fadeUp()} initial="hidden" animate="visible">
      {children}
    </motion.div>
  );
}

/**
 * Blocks that arrive together, one just after the other. Use it for up to eight
 * items: past that, the last ones keep people waiting.
 */
export function Stagger({ className, children, step = 0.04 }: Common & { /** Seconds between two items. */ step?: number }) {
  const safe = useMotionSafe();
  return (
    <motion.div className={className} variants={safe.listStagger(step)} initial="hidden" animate="visible">
      {children}
    </motion.div>
  );
}

export function StaggerItem({ className, children }: Common) {
  const safe = useMotionSafe();
  return (
    <motion.div className={className} variants={safe.fadeUp()}>
      {children}
    </motion.div>
  );
}
