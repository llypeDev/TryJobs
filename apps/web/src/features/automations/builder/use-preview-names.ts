import { useApplicationStatusLabel, useStageLabel } from "@/features/pipeline/use-labels";
import type { ApplicationStatusKey } from "@/features/pipeline/stage-label";
import { useEnumLabels } from "@/lib/enum-labels";

import type { PreviewNames } from "./preview";

const APPLICATION_STATUSES: readonly string[] = ["active", "hired", "rejected", "withdrawn"] satisfies ApplicationStatusKey[];

/** Names for the values a workflow stores, in the viewer's language. */
export function usePreviewNames(jobTitles: Readonly<Record<string, string>> = {}): PreviewNames {
  const stage = useStageLabel();
  const status = useApplicationStatusLabel();
  const { applicationSource, employmentType, workplaceType } = useEnumLabels();
  return {
    stage: (name) => (/^[0-9a-f]{8}-/i.test(name) ? undefined : stage(name)),
    status: (value) =>
      APPLICATION_STATUSES.includes(value) ? status(value as ApplicationStatusKey) : undefined,
    source: applicationSource,
    employmentType,
    workplaceType,
    job: (value) => jobTitles[value],
  };
}
