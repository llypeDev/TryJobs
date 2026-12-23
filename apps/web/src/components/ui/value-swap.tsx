"use client";

import type { ReactNode } from "react";
import { useFormatter, useLocale } from "next-intl";
import { TextMorph } from "torph/react";

/**
 * Renders a stat value and morphs it when it changes (torph): digits roll by
 * place value, in text too. A number is written the way the reader's language
 * does (1.234 in Portuguese) before torph gets it, because torph would write it
 * in English. Reduced motion is respected by torph itself. Non-primitive
 * children render as-is.
 */
export function ValueSwap({ value }: { value: ReactNode }) {
  const format = useFormatter();
  const locale = useLocale();
  if (typeof value !== "string" && typeof value !== "number") {
    return <>{value}</>;
  }
  return (
    <TextMorph
      as="span"
      locale={locale}
      duration={350}
      ease="cubic-bezier(0.16, 1, 0.3, 1)"
      respectReducedMotion
    >
      {typeof value === "number" ? format.number(value) : value}
    </TextMorph>
  );
}
