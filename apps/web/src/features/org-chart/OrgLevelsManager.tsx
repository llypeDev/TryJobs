"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownIcon, ArrowUpIcon, Layers, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";

import { UnsavedChangesDialog } from "@/components/focus-mode/UnsavedChangesDialog";
import { useUnsavedChangesGuard } from "@/components/focus-mode/useUnsavedChangesGuard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FormFooter } from "@/components/ui/form-footer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "@/lib/notification-island/toast";
import { cn, randomId } from "@/lib/utils";

import { JobTitleRulesField, TitleList, useJobTitleRules } from "./JobTitleRules";
import { saveOrgLevelsAction } from "./levels-actions";
import {
  ORG_LEVEL_LIMIT,
  ORG_LEVEL_NAME_MAX,
  countPeople,
  hasRepeatedLevelName,
  placeJobTitles,
  type OrgJobTitleUsage,
  type OrgLevel,
} from "./levels-shared";

type Draft = { index: number | null; level: OrgLevel };

const same = (a: readonly OrgLevel[], b: readonly OrgLevel[]) =>
  JSON.stringify(a.map(({ id, name, titles }) => [id, name, titles])) ===
  JSON.stringify(b.map(({ id, name, titles }) => [id, name, titles]));

/**
 * The levels of the org chart: their order, their names and the job titles each
 * one gathers. Everything is a draft until it is saved, and every change shows
 * at once whom it would put where.
 */
export function OrgLevelsManager({
  levels,
  customized,
  suggested,
  version,
  titles,
}: {
  levels: OrgLevel[];
  /** False while the workspace reads the suggested levels. */
  customized: boolean;
  suggested: OrgLevel[];
  /** The stored list `levels` came from. */
  version: string;
  /** Job titles in use on the chart. */
  titles: OrgJobTitleUsage[];
}) {
  const t = useTranslations("pages.dashboardOrgChart.levelEditor");
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [edited, setEdited] = useState<OrgLevel[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [said, setSaid] = useState("");
  const listId = useId();
  const moved = useRef<{ id: string; by: -1 | 1 } | null>(null);
  const rows = edited ?? levels;
  const dirty = edited !== null && !same(edited, levels);
  const { discardDialogProps } = useUnsavedChangesGuard(dirty && !saving);
  const { byLevel, outside } = useMemo(() => placeJobTitles(rows, titles), [rows, titles]);
  const outsideWithTeam = outside.filter((title) => title.withTeam > 0);
  const isSuggestion = same(rows, suggested);

  // Moving a row takes the focus off its button. Put it back, so the same key
  // can be pressed again; at the end of the list, on the button that still works.
  const moveButtonId = (id: string, by: -1 | 1) => `${listId}-${by < 0 ? "up" : "down"}-${id}`;
  useEffect(() => {
    const last = moved.current;
    if (!last) return;
    moved.current = null;
    const button = (by: -1 | 1) =>
      document.getElementById(moveButtonId(last.id, by)) as HTMLButtonElement | null;
    const same = button(last.by);
    (same && !same.disabled ? same : button(last.by === 1 ? -1 : 1))?.focus();
  });

  const move = (index: number, by: -1 | 1) => {
    const next = [...rows];
    const [level] = next.splice(index, 1);
    next.splice(index + by, 0, level!);
    moved.current = { id: level!.id, by };
    setEdited(next);
    setSaid(t("movedSr", { name: level!.name, position: index + by + 1, total: next.length }));
  };

  const save = () => {
    startSaving(async () => {
      try {
        const result = await saveOrgLevelsAction({
          // Nothing of the workspace's own to keep: the suggestion stays a
          // suggestion, in the language of whoever reads it.
          levels: isSuggestion ? null : rows,
          version,
        });
        if (!result.ok) {
          toast.error(t(`errors.${result.code}`));
          if (result.code === "changedMeanwhile") {
            // Keeping this draft would let the next save undo the other person's work.
            startSaving(() => {
              setEdited(null);
              router.refresh();
            });
          }
          return;
        }
        toast.success(t("saved"));
        startSaving(() => {
          setEdited(null);
          router.refresh();
        });
      } catch {
        toast.error(t("errors.unknown"));
      }
    });
  };

  const newLevel = () =>
    setDraft({
      index: null,
      level: { id: randomId(), name: "", titles: [] },
    });

  const newButton = (
    <Button size="sm" onClick={newLevel} disabled={saving || rows.length >= ORG_LEVEL_LIMIT}>
      <PlusIcon />
      {t("new")}
    </Button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-[15px] font-semibold text-near-ink">{t("title")}</h2>
          <p className="text-small text-soft-ink">{t("description")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuggestion ? null : (
            <Button
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => setEdited(suggested)}
            >
              {t("useSuggestion")}
            </Button>
          )}
          {rows.length > 0 ? newButton : null}
        </div>
      </div>

      <p role="status" className="sr-only">
        {said}
      </p>

      {rows.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          action={newButton}
        />
      ) : null}

      {rows.length > 0 || dirty ? (
        <Card className="gap-0 p-0">
          {rows.length > 0 ? (
            <ol className="divide-y divide-hairline">
              {rows.map((level, index) => {
                const gathered = byLevel[index]!;
                const people = countPeople(gathered);
                return (
                  <li
                    key={level.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-5"
                  >
                    <div className="flex shrink-0 items-center gap-0.5">
                      <RowAction
                        id={moveButtonId(level.id, -1)}
                        label={t("moveUpSr", { name: level.name })}
                        tooltip={t("moveUp")}
                        disabled={saving || index === 0}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUpIcon />
                      </RowAction>
                      <RowAction
                        id={moveButtonId(level.id, 1)}
                        label={t("moveDownSr", { name: level.name })}
                        tooltip={t("moveDown")}
                        disabled={saving || index === rows.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDownIcon />
                      </RowAction>
                    </div>
                    <div className="order-last min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-0">
                      <p className="text-body font-medium text-near-ink [overflow-wrap:anywhere]">
                        {level.name}
                      </p>
                      <p className="text-small text-soft-ink [overflow-wrap:anywhere]">
                        {level.titles.join(" · ")}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "ml-auto shrink-0 text-small tabular-nums",
                        people > 0 ? "text-near-ink" : "text-soft-ink",
                      )}
                    >
                      {t("people", { count: people })}
                    </span>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <RowAction
                        label={t("editSr", { name: level.name })}
                        tooltip={t("edit")}
                        disabled={saving}
                        onClick={() => setDraft({ index, level })}
                      >
                        <PencilIcon />
                      </RowAction>
                      <RowAction
                        label={t("removeSr", { name: level.name })}
                        tooltip={t("remove")}
                        disabled={saving}
                        onClick={() => {
                          setEdited(rows.filter((_, other) => other !== index));
                          setSaid(t("removedSr", { name: level.name }));
                        }}
                      >
                        <Trash2Icon />
                      </RowAction>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : null}
          {dirty ? (
            <FormFooter
              dirty
              saving={saving}
              hint={t("unsaved")}
              saveLabel={t("save")}
              onDiscard={() => setEdited(null)}
              onSave={save}
            />
          ) : null}
        </Card>
      ) : null}

      <div className="space-y-1 text-small text-soft-ink">
        {customized || dirty ? null : <p>{t("suggestionNote")}</p>}
        {rows.length > 0 && outsideWithTeam.length > 0 ? (
          <p>
            {t("outsideWithTeam", {
              count: outsideWithTeam.reduce((total, title) => total + title.withTeam, 0),
            })}{" "}
            <TitleList titles={outsideWithTeam} count="withTeam" />
          </p>
        ) : null}
      </div>

      <LevelDialog
        // A fresh form for each level opened.
        key={draft ? `${draft.level.id}:${draft.index}` : "closed"}
        draft={draft}
        levels={rows}
        titles={titles}
        onClose={() => setDraft(null)}
        onApply={(level) => {
          if (!draft) return;
          setEdited(
            draft.index === null
              ? [...rows, level]
              : rows.map((row, index) => (index === draft.index ? level : row)),
          );
          setDraft(null);
        }}
      />
      <UnsavedChangesDialog {...discardDialogProps} />
    </div>
  );
}

function LevelDialog({
  draft,
  levels,
  titles,
  onClose,
  onApply,
}: {
  draft: Draft | null;
  levels: OrgLevel[];
  titles: OrgJobTitleUsage[];
  onClose: () => void;
  onApply: (level: OrgLevel) => void;
}) {
  const t = useTranslations("pages.dashboardOrgChart.levelEditor");
  const fieldId = useId();
  const [name, setName] = useState(draft?.level.name ?? "");
  const jobTitles = useJobTitleRules(draft?.level.titles ?? []);
  const { rules } = jobTitles;
  const isNew = draft?.index === null;

  /** The whole list as it would be with this level applied, and where this level is in it. */
  const preview = useMemo(() => {
    if (!draft) return { gathered: [], levels: [] as OrgLevel[] };
    const level = { ...draft.level, name, titles: rules };
    const next =
      draft.index === null
        ? [...levels, level]
        : levels.map((row, index) => (index === draft.index ? level : row));
    const at = draft.index ?? next.length - 1;
    return { gathered: placeJobTitles(next, titles).byLevel[at]!, levels: next };
  }, [draft, levels, name, rules, titles]);

  const nameTaken = name.trim() !== "" && hasRepeatedLevelName(preview.levels);

  const submit = () => {
    if (!draft || !name.trim() || nameTaken || jobTitles.all.length === 0) return;
    onApply({ id: draft.level.id, name: name.trim(), titles: jobTitles.all });
  };

  return (
    <Dialog open={draft !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isNew ? t("newTitle") : t("editTitle")}</DialogTitle>
          <DialogDescription>{t("formDescription")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={`${fieldId}-name`}>{t("name")}</Label>
            <Input
              id={`${fieldId}-name`}
              value={name}
              maxLength={ORG_LEVEL_NAME_MAX}
              autoFocus
              required
              placeholder={t("namePlaceholder")}
              aria-invalid={nameTaken || undefined}
              aria-describedby={nameTaken ? `${fieldId}-name-error` : undefined}
              onChange={(event) => setName(event.target.value)}
            />
            {nameTaken ? (
              <p id={`${fieldId}-name-error`} className="text-caption text-danger-rust">
                {t("errors.nameTaken")}
              </p>
            ) : null}
          </div>

          <JobTitleRulesField
            id={`${fieldId}-title`}
            label={t("titles")}
            help={t("titlesHelp")}
            field={jobTitles}
            titles={titles}
          />

          <div
            role="status"
            className="rounded-[var(--radius-inner)] bg-card-inset px-3.5 py-2.5 text-small text-soft-ink"
          >
            {preview.gathered.length > 0 ? (
              <>
                <span className="font-medium text-near-ink">
                  {t("gathers", { count: countPeople(preview.gathered) })}
                </span>{" "}
                <TitleList titles={preview.gathered} />
              </>
            ) : (
              t(rules.length > 0 ? "gathersNobody" : "gathersEmpty")
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button
              type="submit"
              disabled={!name.trim() || nameTaken || jobTitles.all.length === 0}
            >
              {isNew ? t("add") : t("apply")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Icon-only row action with an accessible name and a tooltip. */
function RowAction({
  id,
  label,
  tooltip,
  disabled,
  onClick,
  children,
}: {
  id?: string;
  label: string;
  tooltip: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          id={id}
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}
