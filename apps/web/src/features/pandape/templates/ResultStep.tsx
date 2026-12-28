"use client";

import Link from "next/link";
import type { Route } from "next";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/status-pill";
import { MAX_JOB_QUESTIONS } from "@/features/jobs/config";

import type { PandapeTemplateOutcome } from "./service";
import { StepFooter } from "./StepFooter";

/** What the import did, and what it left for a person to look at. */
export function ResultStep({
  outcomes,
  leftOut,
  onAgain,
}: {
  outcomes: readonly PandapeTemplateOutcome[];
  /** Questions that did not fit, by template key. */
  leftOut: ReadonlyMap<string, readonly string[]>;
  onAgain: () => void;
}) {
  const t = useTranslations("features.pandape.templates");
  const count = (which: PandapeTemplateOutcome["outcome"]) =>
    outcomes.filter((entry) => entry.outcome === which).length;
  const shortened = outcomes.filter((entry) => entry.outcome === "created" && leftOut.has(entry.key));

  return (
    <Card className="gap-4 p-5">
      <div>
        <h2 className="text-base font-semibold text-near-ink">{t("doneTitle")}</h2>
        <p className="text-sm text-soft-ink">
          {t("doneSummary", { created: count("created"), skipped: count("skipped"), failed: count("failed") })}
        </p>
      </div>
      {shortened.length > 0 ? (
        <Callout tone="warning" title={t("leftOutTitle", { max: MAX_JOB_QUESTIONS })}>
          <ul className="list-disc pl-4">
            {shortened.map((entry) => (
              <li key={entry.key}>
                {entry.name}: {leftOut.get(entry.key)?.join("; ")}
              </li>
            ))}
          </ul>
        </Callout>
      ) : null}
      <Callout>{t("notBrought")}</Callout>
      <ul className="max-h-[max(12rem,calc(100dvh-30rem))] space-y-1.5 overflow-auto text-sm">
        {[...outcomes]
          .sort((a, b) => Number(b.outcome === "failed") - Number(a.outcome === "failed"))
          .map((entry) => (
            <li key={entry.key} className="flex items-center gap-2">
              <StatusPill
                tone={entry.outcome === "created" ? "success" : entry.outcome === "skipped" ? "neutral" : "danger"}
              >
                {t(`outcomes.${entry.outcome}`)}
              </StatusPill>
              {entry.outcome === "failed" ? (
                <span className="text-near-ink">{entry.name}</span>
              ) : (
                <Link
                  href={`/dashboard/jobs/templates/${entry.templateId}` as Route}
                  className="text-near-ink underline-offset-2 hover:underline"
                >
                  {entry.name}
                </Link>
              )}
            </li>
          ))}
      </ul>
      <StepFooter>
        <Button variant="outline" onClick={onAgain}>
          {t("importAgain")}
        </Button>
        <Button asChild>
          <Link href={"/dashboard/jobs/templates" as Route}>{t("openLibrary")}</Link>
        </Button>
      </StepFooter>
    </Card>
  );
}
