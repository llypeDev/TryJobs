import "server-only";

import { defaultLocale } from "@/i18n/config";
import { translatorFor } from "@/i18n/translator";

/**
 * A note TryJobs writes on a privacy request. It is stored, and the team that
 * reviews the request reads it, so it uses the default language rather than the
 * one of the candidate or the job that wrote it.
 */
export function dsarNote(
  key: "erasureBlocked" | "portalErasure" | "portalExport",
  values?: Record<string, string>,
): string {
  return translatorFor(defaultLocale, "labels.workspaces.dsar.notes")(key, values);
}
