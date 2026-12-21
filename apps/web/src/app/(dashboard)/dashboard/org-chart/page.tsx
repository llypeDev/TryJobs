import Link from "next/link";
import type { Route } from "next";
import { Network } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/PageHeader";
import { getOrgChartOverview } from "@/features/org-chart/data";
import { ORG_CHART_PATH, orgChartId, orgUnitHref } from "@/features/org-chart/href";
import { OrgChartImportButton } from "@/features/org-chart/OrgChartImportButton";
import { OrgPeopleView } from "@/features/org-chart/OrgPeopleView";
import { OrgUnitsView } from "@/features/org-chart/OrgUnitsView";
import { isUnrestrictedScope } from "@/features/search/scope";
import {
  getRolePolicy,
  requirePagePermission,
} from "@/features/workspaces/permissions-server";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type OrgChartPageProps = {
  searchParams: Promise<{
    view?: string | string[];
    person?: string | string[];
    unit?: string | string[];
    q?: string | string[];
  }>;
};

/** Org chart: the company's units and who reports to whom, as last loaded from the HR system. */
export default async function OrgChartPage({ searchParams }: OrgChartPageProps) {
  const context = await requirePagePermission("members:read");
  const t = await getTranslations("pages.dashboardOrgChart");
  const format = await getFormatter();
  const query = await searchParams;
  const view = query.view === "units" ? "units" : "people";
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";

  const [overview, policy] = await Promise.all([
    getOrgChartOverview(),
    getRolePolicy(context.organization.id, context.roleKey),
  ]);
  // Loading the chart and linking people to members both decide what a role
  // with `unit` job access sees, so they need an unrestricted scope as well.
  const canImport =
    policy.permissions.includes("members:edit") && isUnrestrictedScope(policy.scope);
  const isEmpty = overview.people === 0 && overview.units === 0;

  const tabs: Array<{ key: string; label: string; to: Route; active: boolean }> = [
    { key: "people", label: t("viewPeople"), to: ORG_CHART_PATH as Route, active: view === "people" },
    { key: "units", label: t("viewUnits"), to: orgUnitHref(null), active: view === "units" },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("title")}
        meta={
          isEmpty
            ? undefined
            : [
                t("metaPeople", { count: overview.people }),
                t("metaUnits", { count: overview.units }),
                overview.lastImport
                  ? t("metaUpdated", {
                      date: format.dateTime(overview.lastImport.createdAt, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }),
                    })
                  : null,
              ]
        }
        actions={
          canImport && !isEmpty ? <OrgChartImportButton variant="outline" /> : undefined
        }
      />

      {isEmpty ? (
        <EmptyState
          icon={Network}
          title={t("emptyTitle")}
          description={canImport ? t("emptyDescription") : t("emptyDescriptionReadOnly")}
          action={canImport ? <OrgChartImportButton /> : undefined}
        />
      ) : (
        <>
          <nav
            aria-label={t("views")}
            className="scrollbar-hide flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            {tabs.map((tab) => (
              <Link
                key={tab.key}
                href={tab.to}
                aria-current={tab.active ? "page" : undefined}
                className={cn(
                  "flex h-8 shrink-0 items-center rounded-full px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink",
                  tab.active
                    ? "bg-near-ink text-pure-snow"
                    : "bg-soft-kraft text-soft-ink hover:bg-row-wash hover:text-near-ink",
                )}
              >
                {tab.label}
              </Link>
            ))}
          </nav>

          {view === "units" ? (
            <OrgUnitsView unitId={orgChartId(query.unit)} query={search} />
          ) : (
            <OrgPeopleView
              personId={orgChartId(query.person)}
              query={search}
              canLink={canImport}
            />
          )}
        </>
      )}
    </div>
  );
}
