"use client";

import { useTranslations } from "next-intl";

import { StatusPill, type StatusPillTone } from "@/components/ui/status-pill";
import type { InboxThread } from "@/features/mailbox/data";
import type { MailboxTranslator } from "@/features/mailbox/inbox-filters";
import { stageLabel } from "@/features/pipeline/stage-label";
import { isApplicationOutcome, outcomeTone } from "@/lib/stage-visuals";
import { cn } from "@/lib/utils";

const TONE_TO_PILL: Record<string, StatusPillTone> = {
  neutral: "neutral",
  progress: "info",
  success: "success",
  danger: "danger",
  quiet: "neutral",
};

/** Outcome names reuse the candidates table labels, which already exist in every language. */
const outcomeLabelKey = (outcome: string) => `candidates.table.${outcome}`;

/**
 * Pipeline stage for a linked application. A terminal outcome (hired, rejected)
 * wins; otherwise the stage's name is shown, a built-in one in the viewer's
 * language, with no meaning read from it. Null when the thread has no application.
 */
export function threadStage(thread: InboxThread, t: MailboxTranslator): { label: string; tone: StatusPillTone } | null {
  if (!thread.applicationId) return null;
  const outcome = isApplicationOutcome(thread.applicationStatus) ? thread.applicationStatus : "active";
  if (outcome !== "active") return { label: t(outcomeLabelKey(outcome)), tone: TONE_TO_PILL[outcomeTone(outcome)] ?? "neutral" };
  const label = thread.applicationStageName
    ? stageLabel(thread.applicationStageName, (key) => t(`labels.pipeline.stages.${key}`))
    : t(outcomeLabelKey("active"));
  return { label, tone: "info" };
}

/**
 * Job + stage chips shared by the list row, the reader header and the context
 * panel. A list row keeps them on one short line. The open conversation has the
 * room to show them whole.
 */
export function ThreadChips({ thread, size = "sm", whole = false }: { thread: InboxThread; size?: "sm" | "md"; whole?: boolean }) {
  const tRoot = useTranslations();
  const stage = threadStage(thread, tRoot);
  if (!thread.jobTitle && !stage) return null;
  return (
    <>
      {thread.jobTitle ? (
        <span
          className={cn(
            "bg-card-inset px-2 py-0.5 text-[11px] font-medium text-soft-ink",
            whole ? "max-w-full rounded-[10px] break-words" : "max-w-[11rem] truncate rounded-full",
          )}
          title={whole ? undefined : thread.jobTitle}
        >
          {thread.jobTitle}
        </span>
      ) : null}
      {stage ? (
        <StatusPill
          tone={stage.tone}
          size={size}
          className={whole ? "max-w-full rounded-[10px] leading-tight whitespace-normal" : "max-w-[10rem]"}
        >
          {/* The padding keeps descenders (g, ç) inside the clipped box. */}
          <span className={cn("min-w-0", whole ? "break-words" : "-my-0.5 truncate py-0.5")} title={whole ? undefined : stage.label}>
            {stage.label}
          </span>
        </StatusPill>
      ) : null}
    </>
  );
}
