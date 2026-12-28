import Link from "next/link";
import type { Route } from "next";
import { Download, LayoutTemplate, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { listJobTemplates } from "@/features/job-templates/data";
import { JobTemplatesTable } from "@/features/job-templates/JobTemplatesTable";
import { countDashboardJobs } from "@/features/jobs/data";
import { JobsTabs } from "@/features/jobs/JobsTabs";
import { can, requireAnyPagePermission } from "@/features/workspaces/permissions-server";

export const dynamic = "force-dynamic";

export default async function JobTemplatesPage() {
  await requireAnyPagePermission(["jobs:create", "templates:manage"]);
  const [t, templates, canCreateJob, canManage, canViewJobs] = await Promise.all([
    getTranslations("jobs.templates.list"),
    listJobTemplates(),
    can("jobs:create"),
    can("templates:manage"),
    can("jobs:view"),
  ]);
  // The other tabs are the jobs list and its trash, for whoever may open them.
  const jobs = canViewJobs ? await countDashboardJobs() : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-page text-near-ink">{t("title")}</h1>
        {canManage ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline">
              <Link href={"/dashboard/jobs/templates/import/pandape" as Route}>
                <Download className="size-4" />
                {t("importPandape")}
              </Link>
            </Button>
            <Button asChild>
              <Link href={"/dashboard/jobs/templates/new" as Route}>
                <Plus className="size-4" />
                {t("create")}
              </Link>
            </Button>
          </div>
        ) : null}
      </div>

      <JobsTabs
        active="templates"
        counts={{ jobs: jobs?.live, templates: templates.length, trash: jobs?.trashed }}
      />

      {templates.length > 0 ? (
        <JobTemplatesTable templates={templates} canCreateJob={canCreateJob} canManage={canManage} />
      ) : (
        <EmptyState
          icon={LayoutTemplate}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          action={canManage ? { href: "/dashboard/jobs/templates/new" as Route, label: t("create") } : undefined}
        />
      )}
    </div>
  );
}
