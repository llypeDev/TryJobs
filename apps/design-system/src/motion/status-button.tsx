"use client";

import { Check, LoaderCircle, RotateCw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { duration, easing, useMotionSafe } from "@/lib/motion";

export type ButtonStatus = "idle" | "pending" | "done" | "error";

const icons: Record<ButtonStatus, ReactNode> = {
  idle: null,
  pending: <LoaderCircle className="animate-spin" />,
  done: <Check />,
  error: <RotateCw />,
};

/**
 * A button that tells how the action went. It is as wide as its longest label,
 * so nothing beside it moves, and it keeps the focus while it works.
 */
export function StatusButton({
  status,
  labels,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Button>, "children" | "asChild"> & { status: ButtonStatus; labels: Record<ButtonStatus, string> }) {
  const { reduce, transition } = useMotionSafe();
  const busy = status === "pending";
  return (
    <>
      <Button
        aria-disabled={busy}
        aria-label={labels[status]}
        // `disabled` would drop the focus in the middle of the action.
        onClick={busy ? (event) => event.preventDefault() : onClick}
        {...props}
      >
        <span className="grid place-items-center overflow-hidden">
          {Object.entries(labels).map(([name, label]) => (
            <span key={name} aria-hidden className="invisible flex items-center gap-2 [grid-area:1/1]">
              {icons[name as ButtonStatus]}
              {label}
            </span>
          ))}
          <AnimatePresence initial={false}>
            <motion.span
              key={status}
              className="flex items-center gap-2 [grid-area:1/1]"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }}
              transition={transition({ duration: duration.base, ease: easing.easeOut })}
            >
              {icons[status]}
              {labels[status]}
            </motion.span>
          </AnimatePresence>
        </span>
      </Button>
      <span role="status" className="sr-only">
        {status === "idle" ? "" : labels[status]}
      </span>
    </>
  );
}
