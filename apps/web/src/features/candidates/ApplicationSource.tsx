"use client";

import { SourceLogo } from "@/features/reports/brand-logos";
import { useEnumLabels } from "@/lib/enum-labels";

/** Where an application came from: the site's logo (or an icon) and its name. */
export function ApplicationSource({ source }: { source: string }) {
  const labels = useEnumLabels();
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 align-bottom">
      <SourceLogo source={source} className="size-3.5 shrink-0" />
      <span className="min-w-0 break-words">{labels.applicationSource(source)}</span>
    </span>
  );
}
