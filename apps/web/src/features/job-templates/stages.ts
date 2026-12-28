/**
 * The pipeline a template carries. Client-safe: the editor explains a rule
 * before the server enforces it.
 */
import { z } from "zod";
import {
  DEFAULT_PIPELINE_STAGES,
  STAGE_KINDS,
  effectiveStageKind,
  isTerminalStageKind,
  normalizeStageName,
  stageNameKey,
  validatePipelineShape,
  type StageKind,
} from "@tryjobs/db/stage-kind";

import { MAX_TEMPLATE_STAGES, type JobTemplateStage } from "./shared";

export const MAX_TEMPLATE_STAGE_NAME = 120;

const CUSTOM_STAGE_COLOR = "#E4E4E7";
const COLOR_BY_KIND = new Map(DEFAULT_PIPELINE_STAGES.map((stage) => [stage.kind, stage.color]));

/** The colour a stage of this kind starts with. */
export function stageColorForKind(kind: StageKind): string {
  return COLOR_BY_KIND.get(kind) ?? CUSTOM_STAGE_COLOR;
}

/** The pipeline a template starts from when it stops following the default one. */
export function defaultTemplateStages(): JobTemplateStage[] {
  return DEFAULT_PIPELINE_STAGES.map(({ name, kind, color }) => ({ name, kind, color }));
}

export type TemplateStageIssue =
  | { code: "tooMany" }
  | { code: "emptyName"; index: number }
  | { code: "duplicateName"; index: number }
  | { code: "noActiveStage" };

/**
 * The first rule a list breaks, or null. The same rules a job's own pipeline
 * keeps: names filled and unique (the built-in names of a kind count as one),
 * and somewhere for a new application to land.
 */
export function templateStageIssue(
  stages: ReadonlyArray<Pick<JobTemplateStage, "name" | "kind">>,
): TemplateStageIssue | null {
  if (stages.length > MAX_TEMPLATE_STAGES) return { code: "tooMany" };
  const seen = new Set<string>();
  for (const [index, stage] of stages.entries()) {
    const name = normalizeStageName(stage.name);
    if (!name) return { code: "emptyName", index };
    const key = stageNameKey(name);
    if (seen.has(key)) return { code: "duplicateName", index };
    seen.add(key);
  }
  return validatePipelineShape(stages).length > 0 ? { code: "noActiveStage" } : null;
}

/** Outcome stages (hired, rejected, withdrawn) always close a pipeline. */
export function outcomesLast<T extends { kind: StageKind }>(stages: readonly T[]): T[] {
  return [
    ...stages.filter((stage) => !isTerminalStageKind(stage.kind)),
    ...stages.filter((stage) => isTerminalStageKind(stage.kind)),
  ];
}

const stageSchema = z.object({
  name: z.string().max(400),
  kind: z.enum(STAGE_KINDS),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .catch(undefined),
});

export type ParsedTemplateStages =
  | { ok: true; stages: JobTemplateStage[] | null }
  | { ok: false; issue: TemplateStageIssue | null };

/** Clean stages from a form or an import. Null or an empty list follows the default pipeline. */
export function parseTemplateStages(value: unknown): ParsedTemplateStages {
  let raw: unknown = value;
  if (typeof raw === "string") {
    if (!raw.trim()) return { ok: true, stages: null };
    try {
      raw = JSON.parse(raw);
    } catch {
      return { ok: false, issue: null };
    }
  }
  if (raw == null) return { ok: true, stages: null };
  const parsed = z.array(stageSchema).safeParse(raw);
  if (!parsed.success) return { ok: false, issue: null };
  if (parsed.data.length === 0) return { ok: true, stages: null };
  const stages = outcomesLast(
    parsed.data.map((stage) => ({
      name: normalizeStageName(stage.name).slice(0, MAX_TEMPLATE_STAGE_NAME),
      kind: stage.kind,
      color: stage.color ?? stageColorForKind(stage.kind),
    })),
  );
  const issue = templateStageIssue(stages);
  return issue ? { ok: false, issue } : { ok: true, stages };
}

/** Stages as stored. Anything unreadable follows the default pipeline. */
export function readTemplateStages(stored: unknown): JobTemplateStage[] | null {
  const parsed = parseTemplateStages(stored);
  return parsed.ok ? parsed.stages : null;
}

/** Whether a list is the pipeline every job starts from, whatever its colours. */
export function isDefaultPipeline(stages: ReadonlyArray<Pick<JobTemplateStage, "name" | "kind">>): boolean {
  return (
    stages.length === DEFAULT_PIPELINE_STAGES.length &&
    stages.every((stage, index) => {
      const standard = DEFAULT_PIPELINE_STAGES[index]!;
      return stage.kind === standard.kind && stageNameKey(stage.name) === stageNameKey(standard.name);
    })
  );
}

/**
 * A job's pipeline as a template keeps it: names, kinds and colours. Null when
 * the job never left the default pipeline, so its template keeps following it.
 */
export function templateStagesFromJob(
  stages: ReadonlyArray<{ name: string; kind?: StageKind | null; color: string | null }>,
): JobTemplateStage[] | null {
  const own = stages.map((stage) => {
    const kind = effectiveStageKind(stage);
    return { name: normalizeStageName(stage.name), kind, color: stage.color ?? stageColorForKind(kind) };
  });
  return isDefaultPipeline(own) ? null : readTemplateStages(own);
}
