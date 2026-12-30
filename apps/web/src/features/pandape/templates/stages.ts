/**
 * From the folders of many Pandapé models to one confirmed list of stages.
 * Client-safe and pure.
 */
import { stageNameKey } from "@tryjobs/db/stage-kind";

import type { JobTemplateStage } from "@/features/job-templates/shared";
import { isDefaultPipeline, MAX_TEMPLATE_STAGE_NAME } from "@/features/job-templates/stages";

import { planPipeline } from "../pipeline";
import {
  foldText,
  normalizeFolderName,
  suggestPandapeStageKinds,
  type PandapeFolder,
  type PandapeStageKind,
} from "../shared";
import { isShouting, readableHeading } from "./text";

/** What the importer decides about one folder name, however it was spelled. */
export type FolderChoice = {
  key: string;
  /** The stage's name in TryJobs. */
  name: string;
  /** "skip" leaves the folder out. */
  kind: PandapeStageKind | "skip";
  /** How many models or processes use it. */
  uses: number;
};

/** The nicest spelling in use: not all capitals, not all lower case, then the most common. */
function bestSpelling(spellings: ReadonlyMap<string, number>): string {
  const style = (name: string) => (isShouting(name) || name === name.toLowerCase() ? 1 : 0);
  const [best] = [...spellings].sort((a, b) => style(a[0]) - style(b[0]) || b[1] - a[1]);
  const name = best?.[0] ?? "";
  if (style(name) === 0) return name;
  const heading = readableHeading(name.toUpperCase());
  return heading.charAt(0).toUpperCase() + heading.slice(1);
}

/**
 * Pandapé keeps a "Lead" folder for people who have not applied. TryJobs puts
 * new applications in the first stage, so bringing it would send them there.
 */
function isLeadFolder(key: string): boolean {
  return /^leads?$/.test(key);
}

/** Every folder name in use, once, in the order pipelines usually have them. */
export function folderChoices(pipelines: readonly (readonly PandapeFolder[])[]): FolderChoice[] {
  const found = new Map<string, { spellings: Map<string, number>; positions: number[] }>();
  for (const folders of pipelines) {
    const seen = new Set<string>();
    for (const folder of folders) {
      const name = normalizeFolderName(folder.name);
      const key = foldText(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const entry = found.get(key) ?? { spellings: new Map<string, number>(), positions: [] };
      entry.spellings.set(name, (entry.spellings.get(name) ?? 0) + 1);
      entry.positions.push(folder.sort);
      found.set(key, entry);
    }
  }
  const suggested = suggestPandapeStageKinds(pipelines);
  const usual = (positions: number[]) => [...positions].sort((a, b) => a - b)[Math.floor(positions.length / 2)] ?? 0;
  return [...found]
    .map(([key, { spellings, positions }]) => ({
      key,
      name: bestSpelling(spellings).slice(0, MAX_TEMPLATE_STAGE_NAME),
      kind: isLeadFolder(key) ? ("skip" as const) : (suggested.get(key) ?? "custom"),
      uses: positions.length,
      position: usual(positions),
    }))
    .sort((a, b) => a.position - b.position || b.uses - a.uses || a.name.localeCompare(b.name))
    .map(({ key, name, kind, uses }) => ({ key, name, kind, uses }));
}

/**
 * One template's pipeline with the confirmed names and kinds. Folders given
 * the same name become one stage. Null when it is the default pipeline.
 */
export function templateStages(
  folders: readonly PandapeFolder[],
  choices: ReadonlyMap<string, FolderChoice>,
): JobTemplateStage[] | null {
  const kept: PandapeFolder[] = [];
  const kinds: Record<string, PandapeStageKind> = {};
  const seen = new Set<string>();
  for (const folder of [...folders].sort((a, b) => a.sort - b.sort)) {
    const choice = choices.get(foldText(folder.name));
    const name = normalizeFolderName(choice?.name ?? "");
    if (!choice || choice.kind === "skip" || !name || seen.has(stageNameKey(name))) continue;
    seen.add(stageNameKey(name));
    kept.push({ name, sort: folder.sort });
    kinds[name] = choice.kind;
  }
  if (kept.length === 0) return null;
  const planned = planPipeline(kept, kinds);
  return isDefaultPipeline(planned) ? null : planned;
}
