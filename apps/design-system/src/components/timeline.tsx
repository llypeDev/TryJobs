import type { ComponentType, ReactNode } from "react";

import { IconTile } from "@/components/ui/icon-tile";
import { cn } from "@/lib/utils";

/** What happened to a record, newest first. */
export function Timeline({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <ol aria-label={label} className={cn("stagger-in flex flex-col", className)}>
      {children}
    </ol>
  );
}

export function TimelineItem({
  icon,
  title,
  time,
  dateTime,
  children,
}: {
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  title: ReactNode;
  /** The date as people read it, such as "Hoje, 14:20". */
  time: string;
  /** The same date for machines, such as "2026-03-02T14:20". */
  dateTime: string;
  children?: ReactNode;
}) {
  return (
    <li className="group relative flex gap-3 pb-6 last:pb-0">
      <span aria-hidden className="absolute top-9 bottom-1 left-4 w-px bg-hairline group-last:hidden" />
      <IconTile icon={icon} />
      <div className="min-w-0 flex-1 pt-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="text-body font-medium text-near-ink">{title}</p>
          <time dateTime={dateTime} className="text-caption text-soft-ink">
            {time}
          </time>
        </div>
        {children ? <div className="mt-1 text-small text-soft-ink">{children}</div> : null}
      </div>
    </li>
  );
}
