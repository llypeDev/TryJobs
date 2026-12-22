import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";

import type { OrgTagOption } from "./tags-shared";

/** A person's tags as pills. With `max`, the rest collapse into a "+n" pill. */
export function OrgTagPills({
  tags,
  max,
  className,
}: {
  tags: readonly OrgTagOption[];
  max?: number;
  className?: string;
}) {
  if (tags.length === 0) return null;
  const shown = max && tags.length > max ? tags.slice(0, max) : tags;
  const rest = tags.length - shown.length;
  return (
    <span className={cn("flex flex-wrap items-center gap-1", className)}>
      {shown.map((tag) => (
        <StatusPill key={tag.id} tone={tag.tone} size="sm">
          {tag.name}
        </StatusPill>
      ))}
      {rest > 0 ? (
        <StatusPill tone="neutral" size="sm" dot={false}>
          +{rest}
        </StatusPill>
      ) : null}
    </span>
  );
}
