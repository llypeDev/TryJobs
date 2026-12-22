"use client";

import Link from "next/link";
import type { Route } from "next";
import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useEnumLabels } from "@/lib/enum-labels";

import { RECEIVED_WINDOW_DAYS } from "./catalog";
import type { ReceivedApplications } from "./received";

/**
 * The applications an integration brought lately. With `source`, also the ones
 * that name the same site but came another way, and the way to see them all.
 */
export function ReceivedApplicationsCard({
  received,
  source,
}: {
  received: ReceivedApplications;
  source?: string;
}) {
  const t = useTranslations("features.jobBoards.received");
  const format = useFormatter();
  const labels = useEnumLabels();

  return (
    <Card className="gap-3 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-title font-semibold text-near-ink">{t("title")}</h2>
        <span className="text-sm text-soft-ink">{t("window", { days: RECEIVED_WINDOW_DAYS })}</span>
      </div>
      <div className="space-y-1 text-sm text-soft-ink">
        <p>
          <span className="font-medium text-near-ink">{t("integration", { count: received.integration })}</span>
          {received.lastAt ? ` ${t("last", { date: format.dateTime(received.lastAt, { dateStyle: "medium" }) })}` : null}
        </p>
        {source && received.other > 0 ? (
          <p>{t("other", { count: received.other, source: labels.applicationSource(source) })}</p>
        ) : null}
      </div>
      {source && received.integration + received.other > 0 ? (
        <Button asChild variant="outline" size="sm" className="self-start">
          <Link href={`/dashboard/candidates?source=${source}` as Route}>
            {t("view", { source: labels.applicationSource(source) })}
          </Link>
        </Button>
      ) : null}
    </Card>
  );
}
