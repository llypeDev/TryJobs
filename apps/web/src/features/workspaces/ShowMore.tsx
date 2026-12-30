"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

/** Rows of a long list put on screen at a time. */
const STEP = 50;

/** The start of a long list, and how to see more of it. */
export function useShown<T>(rows: readonly T[], step = STEP) {
  const [limit, setLimit] = useState(step);
  const showMore = useCallback(() => setLimit((current) => current + step), [step]);
  /** Shows the list as far as `count`. Unless told otherwise, a step further at most: for rows just added to it. */
  const showUpTo = useCallback(
    (count: number, most = step) =>
      setLimit((current) => Math.max(current, Math.min(count, current + most))),
    [step],
  );
  return {
    shown: rows.slice(0, limit),
    hidden: Math.max(0, rows.length - limit),
    showMore,
    showUpTo,
  };
}

/** Under a list cut short by {@link useShown}. */
export function ShowMore({ hidden, onClick }: { hidden: number; onClick: () => void }) {
  const t = useTranslations("features.workspaces.longList");
  if (hidden === 0) return null;
  return (
    <div className="flex justify-center py-2">
      <Button type="button" variant="ghost" size="sm" onClick={onClick}>
        {t("showMore", { count: hidden })}
      </Button>
    </div>
  );
}
