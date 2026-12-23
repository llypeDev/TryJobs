import Link from "next/link";
import { useTranslations } from "next-intl";
import type { Route } from "next";
import { GitBranch } from "lucide-react";

import type { PipelineOverview } from "@/features/dashboard/widgets";
import { Tile, TileHeader, TileLink, EmptyHint } from "./primitives";
import { PipelineJobSelect } from "./PipelineJobSelect";
import { StageDot } from "@/components/ui/stage-dot";
import { stageLabel } from "@/features/pipeline/stage-label";
import { stagePaint } from "@/lib/stage-colors";

/** One job's funnel. Each stage has the colour chosen in the stage editor, as on the board. */
export function PipelineOverviewCard({
  data,
  className,
}: {
  data: PipelineOverview;
  className?: string;
}) {
  const t = useTranslations("shell.pipelineOverview");
  const tStages = useTranslations("labels.pipeline.stages");
  // The pipeline page reads `?job=`; keep the job chosen here when leaving.
  const pipelineHref = (
    data.selected ? `/dashboard/pipeline?job=${data.selected.id}` : "/dashboard/pipeline"
  ) as Route;
  // The pipeline page has no per-stage filter, so a stage opens the same job as
  // a board, where its column sits.
  const boardHref = `${pipelineHref}&view=board` as Route;

  return (
    <Tile className={className}>
      <TileHeader
        icon={GitBranch}
        title={t("title")}
        action={<TileLink href={pipelineHref}>{t("view")}</TileLink>}
      />
      <div className="flex flex-1 flex-col gap-4 px-5 pb-5 pt-4">
        {data.selected ? (
          <>
            <p className="text-[14px] font-medium break-words text-near-ink">{data.selected.title}</p>

            {/* Segmented funnel bar */}
            <div className="flex h-2 w-full gap-1 overflow-hidden">
              {data.total > 0 ? (
                data.stages.map((stage) =>
                  stage.count > 0 ? (
                    <div
                      key={stage.name}
                      className="h-full rounded-full"
                      style={{
                        width: `${(stage.count / data.total) * 100}%`,
                        backgroundColor: stagePaint(stage.color),
                      }}
                    />
                  ) : null,
                )
              ) : (
                <div className="h-full w-full rounded-full bg-card-inset" />
              )}
            </div>

            {/* Stage counts */}
            <div className="grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-5">
              {data.stages.map((stage) => (
                <Link
                  key={stage.name}
                  href={boardHref}
                  className="flex min-w-0 flex-col justify-between rounded-[var(--radius-md)] transition-colors hover:bg-row-wash focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink"
                >
                  <div className="flex items-start gap-1.5">
                    <StageDot color={stage.color} className="mt-1" />
                    <span className="min-w-0 text-xs break-words text-soft-ink">
                      {stageLabel(stage.name, tStages)}
                    </span>
                  </div>
                  <p className="font-display mt-1 text-[24px] leading-none tabular-nums text-near-ink">
                    {stage.count}
                  </p>
                </Link>
              ))}
            </div>

            <div className="mt-auto pt-1">
              <PipelineJobSelect jobs={data.jobs} selectedId={data.selected.id} />
            </div>
          </>
        ) : (
          <EmptyHint
            icon={GitBranch}
            title={t("emptyTitle")}
            text={t("emptyText")}
            action={{ label: t("create"), href: "/dashboard/jobs/new" as Route }}
          />
        )}
      </div>
    </Tile>
  );
}
