"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  DEFAULT_PIPELINE_STAGES,
  STAGE_KINDS,
  isTerminalStageKind,
  type StageKind,
} from "@tryjobs/db/stage-kind";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StageDot } from "@/components/ui/stage-dot";
import { Switch } from "@/components/ui/switch";
import { useStageLabel } from "@/features/pipeline/use-labels";

import { MAX_TEMPLATE_STAGES, type JobTemplateStage } from "./shared";
import {
  MAX_TEMPLATE_STAGE_NAME,
  defaultTemplateStages,
  outcomesLast,
  stageColorForKind,
  templateStageIssue,
} from "./stages";

/** `shown` is what the person reads and types; `name` is what is stored until they type. */
type DraftStage = JobTemplateStage & { key: number; shown: string };

let lastKey = 0;
function draftStage(stage: JobTemplateStage, shown: string): DraftStage {
  lastKey += 1;
  return { ...stage, key: lastKey, shown };
}

/**
 * The pipeline of a template: the default one, or its own list. Posted as JSON
 * in `templateStagesJson`; an empty value follows the default pipeline.
 */
export function TemplateStagesEditor({ initial }: { initial: JobTemplateStage[] | null }) {
  const t = useTranslations("jobs.templates.stages");
  const kindNames = useTranslations("labels.pipeline.stageKinds");
  const stageLabel = useStageLabel();
  const ids = useId();
  const hidden = useRef<HTMLInputElement>(null);

  const toDraft = (stage: JobTemplateStage) => draftStage(stage, stageLabel(stage.name));
  const [stages, setStages] = useState<DraftStage[] | null>(() => initial?.map(toDraft) ?? null);

  const posted = stages
    ? JSON.stringify(
        stages.map(({ name, shown, kind, color }) => ({
          name: shown === stageLabel(name) ? name : shown,
          kind,
          color,
        })),
      )
    : "";
  // The form notices edits through its own input events, which a value set by
  // React does not send. Reordering or removing a stage must count as an edit.
  const lastPosted = useRef(posted);
  useEffect(() => {
    if (lastPosted.current === posted) return;
    lastPosted.current = posted;
    hidden.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [posted]);

  const issue = stages
    ? templateStageIssue(stages.map((stage) => ({ name: stage.shown, kind: stage.kind })))
    : null;

  function patch(key: number, change: Partial<DraftStage>) {
    setStages((current) =>
      current ? outcomesLast(current.map((stage) => (stage.key === key ? { ...stage, ...change } : stage))) : current,
    );
  }

  function move(index: number, step: -1 | 1) {
    setStages((current) => {
      if (!current) return current;
      const next = [...current];
      [next[index], next[index + step]] = [next[index + step]!, next[index]!];
      return next;
    });
  }

  /** Outcomes always close the pipeline, so a stage only moves among its own group. */
  function canMove(index: number, step: -1 | 1): boolean {
    const from = stages?.[index];
    const to = stages?.[index + step];
    return Boolean(from && to && isTerminalStageKind(from.kind) === isTerminalStageKind(to.kind));
  }

  function add() {
    setStages((current) =>
      current
        ? outcomesLast([
            ...current,
            toDraft({ name: "", kind: "custom", color: stageColorForKind("custom") }),
          ])
        : current,
    );
  }

  return (
    <div className="space-y-5">
      <input ref={hidden} type="hidden" name="templateStagesJson" value={posted} />
      <div className="flex items-start justify-between gap-4 rounded-lg border border-hairline px-4 py-3">
        <div className="space-y-0.5">
          <Label htmlFor={`${ids}-own`}>{t("own")}</Label>
          <p className="text-xs text-soft-ink">
            {t("ownHint", { stages: DEFAULT_PIPELINE_STAGES.map((stage) => stageLabel(stage.name)).join(", ") })}
          </p>
        </div>
        <Switch
          id={`${ids}-own`}
          checked={stages !== null}
          onCheckedChange={(own) => setStages(own ? (initial ?? defaultTemplateStages()).map(toDraft) : null)}
        />
      </div>

      {stages ? (
        <>
          <ol className="space-y-2">
            {stages.map((stage, index) => {
              const invalid =
                issue && "index" in issue && issue.index === index ? t(`issues.${issue.code}`) : null;
              return (
                <li key={stage.key} className="rounded-[var(--radius-inner)] bg-card-inset p-2.5">
                  <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                    <StageDot color={stage.color} className="size-2.5" />
                    <Input
                      value={stage.shown}
                      maxLength={MAX_TEMPLATE_STAGE_NAME}
                      aria-label={t("nameOf", { position: index + 1 })}
                      aria-invalid={invalid ? true : undefined}
                      onChange={(event) => patch(stage.key, { shown: event.target.value })}
                      className="min-w-40 flex-1"
                    />
                    <Select
                      value={stage.kind}
                      onValueChange={(value) => {
                        const kind = value as StageKind;
                        patch(stage.key, { kind, color: stageColorForKind(kind) });
                      }}
                    >
                      <SelectTrigger className="w-40" aria-label={t("kindOf", { position: index + 1 })}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STAGE_KINDS.map((kind) => (
                          <SelectItem key={kind} value={kind}>
                            {kindNames(kind)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="ml-auto flex items-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={!canMove(index, -1)}
                        aria-label={t("moveUp", { name: stage.shown })}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={!canMove(index, 1)}
                        aria-label={t("moveDown", { name: stage.shown })}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("remove", { name: stage.shown })}
                        onClick={() =>
                          setStages((current) => current?.filter((entry) => entry.key !== stage.key) ?? null)
                        }
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                  {invalid ? (
                    <p role="alert" className="mt-1.5 pl-5 text-xs text-destructive">
                      {invalid}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {issue && !("index" in issue) ? (
            <p role="alert" className="text-xs text-destructive">
              {t(`issues.${issue.code}`, { max: MAX_TEMPLATE_STAGES })}
            </p>
          ) : null}
          <Button type="button" variant="outline" size="sm" onClick={add} disabled={stages.length >= MAX_TEMPLATE_STAGES}>
            <Plus />
            {t("add")}
          </Button>
        </>
      ) : null}
    </div>
  );
}
