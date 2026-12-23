"use client";

import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useTranslations } from "next-intl";
import { BellIcon, BellSlashIcon } from "@/components/ui/icons/phosphor";
import type { PipelineOrigin } from "@/features/candidates/origin";
import { CandidateCard } from "@/features/pipeline/CandidateCard";
import type {
  PipelineApplication,
  PipelineStage,
} from "@/features/pipeline/data";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StageDot } from "@/components/ui/stage-dot";
import { stageLabel } from "@/features/pipeline/stage-label";
import { stagePaint } from "@/lib/stage-colors";
import { isTerminalStage, stageDisplayName } from "@/lib/stage-visuals";
import { cn } from "@/lib/utils";

type StageColumnProps = {
  stage: PipelineStage;
  /** The cards to render (already capped by the board). */
  applications: PipelineApplication[];
  /** The true number of candidates in this column after filters. */
  totalCount: number;
  /** Cards not rendered yet. */
  remainingCount: number;
  /** How many the "Show more" control reveals (one page, or what is left). */
  revealCount: number;
  selectedIds: Set<string>;
  pendingIds: Set<string>;
  onSelect: (applicationId: string, selected: boolean) => void;
  /** Select every card of the column (after filters). */
  onSelectColumn: (stageId: string) => void;
  /** Origin for the profiles opened from this column's cards. */
  cardOrigin?: PipelineOrigin;
  onToggleStageEmail: (stageId: string, enabled: boolean) => void;
  onShowMore: (stageId: string) => void;
};

/**
 * One stage of the board. The header carries the colour chosen in the stage
 * editor, as a dot and a thin line, so the column is recognised at a glance and
 * the cards stay neutral. Terminal columns (hired, rejected, withdrawn) are the
 * archive of the funnel, not the work in it, so their surface and title recede.
 */
export function StageColumn({
  stage,
  applications,
  totalCount,
  remainingCount,
  revealCount,
  selectedIds,
  pendingIds,
  onSelect,
  onSelectColumn,
  cardOrigin,
  onToggleStageEmail,
  onShowMore,
}: StageColumnProps) {
  const { isOver, setNodeRef } = useDroppable({
    id: stage.id,
    data: { type: "stage", stageId: stage.id },
  });
  const emailOn = stage.emailConfig.candidateUpdatesEnabled;
  const terminal = isTerminalStage(stage);
  const t = useTranslations("features.pipeline.StageColumn");
  const tStages = useTranslations("labels.pipeline.stages");
  const displayName = stageLabel(stageDisplayName(stage), tStages);

  return (
    <section
      ref={setNodeRef}
      aria-label={t("columnLabel", { name: displayName, count: totalCount })}
      className={cn(
        // The column is a region of paper, not a bordered grey box. Depth is
        // luminance: paper column on the snow stage, and the drop target lights
        // up with the sage wash rather than a coloured border.
        "flex min-w-0 flex-col rounded-[var(--radius-card)] transition-colors duration-150",
        terminal ? "bg-card-inset/60" : "bg-card-inset",
        isOver && "bg-lime-wash",
      )}
    >
      <div
        className={cn(
          "sticky top-0 z-10 rounded-t-[var(--radius-card)] px-3.5 pb-2.5 pt-3.5",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <StageDot color={stage.color} className="size-2.5" />
            <h2
              className={cn(
                "line-clamp-2 min-w-0 text-[13.5px] leading-snug font-semibold break-words",
                terminal ? "text-soft-ink" : "text-near-ink",
              )}
              title={displayName}
            >
              {displayName}
            </h2>
            <span className="font-chrome tabular-nums rounded-full bg-pure-snow px-2 py-0.5 text-[11.5px] leading-none text-soft-ink">
              {totalCount}
            </span>
          </div>

          {/*
            The bell used to sit in every column header as a coloured toggle ,
            five always-on switches for a setting you change once. It moved into
            a per-column overflow, which is where rare configuration belongs.
          */}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t("stageSettings", { name: displayName })}
              className="flex size-6 shrink-0 items-center justify-center rounded-full text-quiet-mist opacity-0 transition-opacity hover:text-near-ink focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/board:opacity-100 data-[state=open]:opacity-100"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <circle cx="12" cy="5" r="1" />
                <circle cx="12" cy="12" r="1" />
                <circle cx="12" cy="19" r="1" />
              </svg>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56">
              <DropdownMenuItem
                className="gap-2.5"
                disabled={totalCount === 0}
                onSelect={() => onSelectColumn(stage.id)}
              >
                {t("selectColumn")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="gap-2.5"
                onClick={() => onToggleStageEmail(stage.id, !emailOn)}
              >
                {emailOn ? (
                  <BellSlashIcon className="size-4 text-soft-ink" />
                ) : (
                  <BellIcon className="size-4 text-soft-ink" />
                )}
                {emailOn
                  ? t("stopEmailing")
                  : t("emailWhenReached")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <span
          aria-hidden="true"
          className="mt-2.5 block h-0.5 rounded-full"
          style={{ backgroundColor: stagePaint(stage.color) }}
        />
      </div>

      <SortableContext
        items={applications.map((application) => application.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="relative flex max-h-[calc(100vh-15rem)] flex-1 flex-col gap-2 overflow-y-auto px-2.5 pb-2.5">
          {applications.map((application) => (
            <CandidateCard
              key={application.id}
              application={application}
              selected={selectedIds.has(application.id)}
              pending={pendingIds.has(application.id)}
              onSelect={onSelect}
              origin={cardOrigin}
            />
          ))}
          {remainingCount > 0 ? (
            <button
              type="button"
              onClick={() => onShowMore(stage.id)}
              aria-label={t("showMoreHidden", { count: revealCount, remaining: remainingCount, name: displayName })}
              className="font-chrome rounded-[var(--radius-md)] px-2 py-2 text-center text-[12px] text-soft-ink transition-colors hover:bg-row-wash hover:text-near-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink"
            >
              {t("showMore", { count: revealCount })}
            </button>
          ) : null}
          {totalCount === 0 ? (
            /*
             * An empty column is the normal state of a healthy funnel, so it
             * says almost nothing. The old dashed "Drop candidates here" box in
             * every empty column shouted five times about an absence.
             */
            <div
              className={cn(
                "flex min-h-16 items-center justify-center rounded-[var(--radius-md)] text-center transition-colors",
                isOver ? "text-success-olive" : "text-quiet-mist",
              )}
            >
              <span className="font-chrome text-[11px]">
                {isOver ? t("dropToMove") : t("empty")}
              </span>
            </div>
          ) : null}
        </div>
      </SortableContext>
    </section>
  );
}
