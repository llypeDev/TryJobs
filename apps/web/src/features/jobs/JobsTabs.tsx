import Link from "next/link";
import type { Route } from "next";
import type { ReactNode } from "react";
import { LayoutTemplate, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

export type JobsTab = "jobs" | "templates" | "trash";

/** The views of the jobs area. A tab without a count is one the reader cannot open. */
export function JobsTabs({
  active,
  counts,
}: {
  active: JobsTab;
  counts: { jobs?: number; templates?: number; trash?: number };
}) {
  const t = useTranslations("jobs.list");
  return (
    <div role="tablist" aria-label={t("view")} className="flex w-fit flex-wrap items-center gap-1.5">
      {counts.jobs === undefined ? null : (
        <Tab href="/dashboard/jobs" active={active === "jobs"} count={counts.jobs}>
          {t("allJobs")}
        </Tab>
      )}
      {counts.templates === undefined ? null : (
        <Tab href="/dashboard/jobs/templates" active={active === "templates"} count={counts.templates}>
          <LayoutTemplate aria-hidden className="size-3.5" />
          {t("templates")}
        </Tab>
      )}
      {counts.trash === undefined ? null : (
        <Tab href="/dashboard/jobs?view=trash" active={active === "trash"} count={counts.trash}>
          <Trash2 aria-hidden className="size-3.5" />
          {t("trash")}
        </Tab>
      )}
    </div>
  );
}

function Tab({
  href,
  active,
  count,
  children,
}: {
  href: string;
  active: boolean;
  count: number;
  children: ReactNode;
}) {
  return (
    <Link
      href={href as Route}
      role="tab"
      aria-selected={active}
      className={cn(
        "flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink",
        active
          ? "bg-near-ink text-pure-snow"
          : "bg-soft-kraft text-soft-ink hover:bg-row-wash hover:text-near-ink",
      )}
    >
      {children}
      <span className="tabular-nums opacity-70">{count}</span>
    </Link>
  );
}
