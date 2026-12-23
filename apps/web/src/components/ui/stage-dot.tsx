import { stagePaint } from "@/lib/stage-colors";
import { cn } from "@/lib/utils";

/**
 * A stage's colour as a dot beside its name. Decorative: the name is always
 * written next to it, so the colour never carries meaning alone.
 */
export function StageDot({
  color,
  className,
}: {
  color: string | null | undefined;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-2 shrink-0 rounded-full", className)}
      style={{ backgroundColor: stagePaint(color) }}
    />
  );
}
