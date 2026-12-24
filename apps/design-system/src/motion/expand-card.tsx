"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Dialog } from "radix-ui";
import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { duration, easing, spring, useMotionSafe } from "@/lib/motion";

/**
 * A card that grows into a window, so people see where the window came from and
 * where it goes back to. Use it when the window shows the rest of that card;
 * for anything else, a plain dialog is enough.
 */
export function ExpandCard({ title, summary, children }: { title: string; summary: ReactNode; children: ReactNode }) {
  const { reduce, transition } = useMotionSafe();
  const [open, setOpen] = useState(false);
  const id = useId();
  // Under reduced motion the two are unrelated, and the window just fades.
  const shared = (part: string) => (reduce ? undefined : `${id}-${part}`);
  const settle = transition(spring.gentle);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <motion.button
          type="button"
          layoutId={shared("card")}
          transition={settle}
          style={{ borderRadius: 16 }}
          className="block w-full cursor-pointer bg-pure-snow p-5 text-left shadow-[var(--shadow-card)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <motion.span layoutId={shared("title")} transition={settle} className="block w-fit text-title font-semibold text-near-ink">
            {title}
          </motion.span>
          <span className="mt-1 block text-small text-soft-ink">{summary}</span>
        </motion.button>
      </Dialog.Trigger>
      <AnimatePresence>
        {open ? (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition({ duration: duration.base, ease: easing.easeOut })} />
            </Dialog.Overlay>
            <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-4">
              <Dialog.Content asChild forceMount aria-describedby={undefined}>
                <motion.div
                  layoutId={shared("card")}
                  transition={settle}
                  style={{ borderRadius: 16 }}
                  {...(reduce ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } } : {})}
                  className="pointer-events-auto max-h-[85dvh] w-full max-w-[480px] overflow-y-auto bg-pure-snow p-6 text-near-ink shadow-[var(--shadow-float)] outline-none"
                >
                  <div className="flex items-start justify-between gap-4">
                    <Dialog.Title asChild>
                      <motion.h2 layoutId={shared("title")} transition={settle} className="w-fit text-heading font-semibold">
                        {title}
                      </motion.h2>
                    </Dialog.Title>
                    <Dialog.Close asChild>
                      <Button variant="ghost" size="icon-sm" aria-label="Fechar" className="-mt-1 -mr-2">
                        <X />
                      </Button>
                    </Dialog.Close>
                  </div>
                  <motion.div
                    className="mt-3 text-body text-soft-ink"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={transition({ duration: duration.fast, ease: easing.easeOut })}
                  >
                    {children}
                  </motion.div>
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        ) : null}
      </AnimatePresence>
    </Dialog.Root>
  );
}
