import {
  BUILT_IN_STAGE_NAMES,
  builtInStageKind,
  type NamedStageKind,
} from "@tryjobs/db/stage-kind";

/**
 * Translator for `labels.pipeline.stages`, or any function that resolves a
 * stage id to its label.
 */
export type StageLabelTranslator = (key: string) => string;

/**
 * Display label for a stage. A stage that still has a built-in name (see
 * `BUILT_IN_STAGE_NAMES`) is shown in the viewer's language, from
 * `labels.pipeline.stages`. Names typed by people are returned unchanged.
 * Use this for display only, never for comparisons or stored values.
 */
export function stageLabel(name: string, t: StageLabelTranslator): string {
  const kind = builtInStageKind(name);
  return kind ? t(kind) : name;
}

/**
 * The stored built-in names, lowercased, that a search text finds by what the
 * viewer reads: typing "entrev" must find a stage stored as "Interview".
 */
export function builtInStageNamesMatching(query: string, t: StageLabelTranslator): string[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  return (Object.keys(BUILT_IN_STAGE_NAMES) as NamedStageKind[]).flatMap((kind) => {
    const { name, english } = BUILT_IN_STAGE_NAMES[kind];
    return [t(kind), name, english].some((shown) => shown.toLowerCase().includes(needle))
      ? [name.toLowerCase(), english.toLowerCase()]
      : [];
  });
}

/** Application statuses that have a label under `ui.statusBadge`. */
export type ApplicationStatusKey = "active" | "hired" | "rejected" | "withdrawn";

/** Display label for an application status, in the viewer's language. */
export function applicationStatusLabel(
  status: ApplicationStatusKey,
  t: StageLabelTranslator,
): string {
  return t(status);
}
