import type { ReactNode } from "react";

/** The actions of a step, in sight however long the list above them is. Closes a card with `p-5`. */
export function StepFooter({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-5 -mb-5 flex flex-wrap items-center justify-between gap-3 rounded-b-[var(--radius-card)] border-t border-hairline bg-card px-5 py-3">
      {children}
    </div>
  );
}
