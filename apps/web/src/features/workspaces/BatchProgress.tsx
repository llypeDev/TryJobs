"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

import { inBatches } from "./invite-batch";

/**
 * Takes a long list through a server action a part at a time, with how far it
 * got and a way to stop once the part under way is done.
 */
export function useBatchRun() {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [stopping, setStopping] = useState(false);
  const stopped = useRef(false);
  // Leaving the page stops it too: nobody would be left to read the result.
  useEffect(
    () => () => {
      stopped.current = true;
    },
    [],
  );

  return {
    /** Null when nothing is running. */
    progress,
    stopping,
    stop: () => {
      stopped.current = true;
      setStopping(true);
    },
    /** `send` gets each part, and whether it is the last, and answers whether to go on. */
    run: async <T,>(
      items: readonly T[],
      send: (part: T[], last: boolean) => Promise<boolean>,
    ): Promise<void> => {
      stopped.current = false;
      setStopping(false);
      let done = 0;
      setProgress({ done, total: items.length });
      for (const part of inBatches(items)) {
        const goOn = await send(part, done + part.length >= items.length);
        done += part.length;
        setProgress({ done, total: items.length });
        if (!goOn || stopped.current) break;
      }
      setProgress(null);
    },
  };
}

/** How far a batch run got, and the button that stops it. */
export function BatchProgress({
  progress: { done, total },
  stopping,
  onStop,
}: {
  progress: { done: number; total: number };
  stopping: boolean;
  onStop: () => void;
}) {
  const t = useTranslations("features.workspaces.batchProgress");
  const label = t("sent", { done, total });
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-small text-near-ink tabular-nums" aria-live="polite">
          {label}
        </p>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-label={label}
          className="h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full bg-primary transition-[width]"
            style={{ width: `${total > 0 ? (done / total) * 100 : 0}%` }}
          />
        </div>
      </div>
      <Button type="button" variant="outline" size="sm" disabled={stopping} onClick={onStop}>
        {stopping ? t("stopping") : t("stop")}
      </Button>
    </div>
  );
}
