import Link from "next/link";
import type { Route } from "next";
import { Network } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/PageHeader";
import { getOrgChartOverview } from "@/features/org-chart/data";
import {
  ORG_CHART_PATH,
  ORG_LEVELS_HREF,
  ORG_TAGS_HREF,
  orgChartId,
  orgUnitHref,
} from "@/features/org-chart/href";
import { getOrgLevelEditor } from "@/features/org-chart/levels";
import { orgLevelId } from "@/features/org-chart/levels-shared";
import { OrgChartImportButton } from "@/features/org-chart/OrgChartImportButton";
import { OrgLevelsManager } from "@/features/org-chart/OrgLevelsManager";
import { OrgPeopleView } from "@/features/org-chart/OrgPeopleView";
import { OrgTagsManager } from "@/features/org-chart/OrgTagsManager";
import { OrgUnitsView } from "@/features/org-chart/OrgUnitsView";
import { listOrgTagCatalog } from "@/features/org-chart/tags";
import { isUnrestrictedScope } from "@/features/search/scope";
import {
  getRolePolicy,
  requirePagePermission,
} from "@/features/workspaces/permissions-server";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Views of the page. The last two set the chart up and need their own permission. */
const VIEWS = ["people", "units", "levels", "tags"] as const;
type OrgChartView = (typeof VIEWS)[number];

type OrgChartPageProps = {
  searchParams: Promise<{
    view?: string | string[];
    person?: string | string[];
    unit?: string | string[];
    tag?: string | string[];
    level?: string | string[];
    page?: string | string[];
    q?: string | string[];
  }>;
};

/**
 * Org chart: the company's units and who reports to whom, as last loaded from
 * the HR system. A member whose role is limited to their own unit sees that
 * part of it only (see `features/org-chart/reach.ts`).
 */
export default async function OrgChartPage({ searchParams }: OrgChartPageProps) {
  const context = await requirePagePermission("org_chart:view");
  const t = await getTranslations("pages.dashboardOrgChart");
  const format = await getFormatter();
  const query = await searchParams;
  const requestedView = VIEWS.find((view) => view === query.view) ?? "people";
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";

  const [overview, policy] = await Promise.all([
    getOrgChartOverview(),
    getRolePolicy(context.organization.id, context.roleKey),
  ]);
  // Loading the chart and linking people to members both decide what a role
  // with `unit` job access sees, so they need an unrestricted scope as well.
  const canImport =
    policy.permissions.includes("members:edit") && isUnrestrictedScope(policy.scope);
  const canSetUp = policy.permissions.includes("org_tags:manage");
  // Levels and tags are their own permission: asking for them without it lands on the chart.
  const view =
    (requestedView === "tags" || requestedView === "levels") && !canSetUp
      ? "people"
      : requestedView;
  const isEmpty = overview.people === 0 && overview.units === 0;
  // A member limited to their own part sees nothing until someone says which
  // person on the chart they are, or which part of it they serve.
  const notLinked =
    overview.reach === "own" && !overview.viewerPersonId && !overview.servesChart;

  const tabs: Array<{ key: OrgChartView; label: string; to: Route }> = [
    { key: "people", label: t("viewPeople"), to: ORG_CHART_PATH as Route },
    { key: "units", label: t("viewUnits"), to: orgUnitHref(null) },
    ...(canSetUp
      ? ([
          { key: "levels", label: t("viewLevels"), to: ORG_LEVELS_HREF },
          { key: "tags", label: t("viewTags"), to: ORG_TAGS_HREF },
        ] as const)
      : []),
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

      {isEmpty && notLinked ? (
        <EmptyState
          icon={Network}
          title={t("notLinkedTitle")}
          description={t("notLinkedDescription")}
        />
      ) : isEmpty ? (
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
                aria-current={tab.key === view ? "page" : undefined}
                className={cn(
                  "flex h-8 shrink-0 items-center rounded-full px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink",
                  tab.key === view
                    ? "bg-near-ink text-pure-snow"
                    : "bg-soft-kraft text-soft-ink hover:bg-row-wash hover:text-near-ink",
                )}
              >
                {tab.label}
              </Link>
            ))}
          </nav>

          {view === "levels" ? (
            <OrgLevelsManager {...await getOrgLevelEditor()} />
          ) : view === "tags" ? (
            <OrgTagsManager tags={await listOrgTagCatalog()} />
          ) : view === "units" ? (
            <OrgUnitsView
              unitId={orgChartId(query.unit)}
              query={search}
              reach={overview.reach}
            />
          ) : (
            <OrgPeopleView
              personId={orgChartId(query.person)}
              levelId={orgLevelId(query.level)}
              page={typeof query.page === "string" ? Number.parseInt(query.page, 10) || 1 : 1}
              tagId={orgChartId(query.tag)}
              query={search}
              canLink={canImport}
              reach={overview.reach}
            />
          )}
        </>
      )}
    </div>
  );
}
