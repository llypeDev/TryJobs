"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

import { duration, easing, useMotionSafe } from "@/lib/motion";

/**
 * Content that opens in place and pushes the rest down. It stays mounted, so
 * what was typed inside is kept; while closed it cannot be reached. The button
 * that controls it needs `aria-expanded` and `aria-controls={id}`.
 */
export function Collapse({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  const { transition } = useMotionSafe();
  return (
    <motion.div
      id={id}
      inert={!open}
      initial={false}
      animate={open ? { height: "auto", opacity: 1 } : { height: 0, opacity: 0 }}
      transition={transition({ duration: open ? duration.base : duration.fast, ease: easing.easeOut })}
      className="overflow-hidden"
    >
      {children}
    </motion.div>
  );
}
