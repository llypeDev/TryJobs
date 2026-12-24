"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState, type ReactNode } from "react";

import { duration, easing, useMotionSafe } from "@/lib/motion";

const DISTANCE = 24;

/** The screens of a wizard. Going forward comes from the right, back from the left. */
export function StepTransition({ step, children }: { /** Index of the current step. */ step: number; children: ReactNode }) {
  const { reduce, transition } = useMotionSafe();
  const [last, setLast] = useState({ step, direction: 1 });
  if (last.step !== step) setLast({ step, direction: step > last.step ? 1 : -1 });
  const distance = reduce ? 0 : DISTANCE * last.direction;

  return (
    // The padding leaves room for focus rings, which the clip would cut.
    <div className="relative -m-1 overflow-x-clip p-1">
      <AnimatePresence initial={false} mode="popLayout" custom={distance}>
        <motion.div
          key={step}
          custom={distance}
          variants={{
            enter: (from: number) => ({ opacity: 0, x: from }),
            shown: { opacity: 1, x: 0 },
            exit: (from: number) => ({ opacity: 0, x: -from }),
          }}
          initial="enter"
          animate="shown"
          exit="exit"
          transition={transition({ duration: duration.base, ease: easing.easeOut })}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
