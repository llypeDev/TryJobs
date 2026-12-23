import Link from "next/link";
import { Building2, ChevronRight } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/ui/empty-state";
import { StatusPill } from "@/components/ui/status-pill";

import {
  ORG_SEARCH_LIMIT,
  getOrgUnitFocus,
  searchOrgUnits,
  type OrgChartOverview,
  type OrgUnitRow,
} from "./data";
import { orgUnitHref } from "./href";
import { OrgPersonCard } from "./OrgPersonCard";
import { OrgSearchForm } from "./OrgSearchForm";

/** Units as rows: name and code, type, units below and people. */
async function UnitsTable({ rows }: { rows: (OrgUnitRow & { trail?: string[] })[] }) {
  const [t, format] = await Promise.all([
    getTranslations("pages.dashboardOrgChart.units"),
    getFormatter(),
  ]);
  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-mist-border bg-card">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-soft-ink">
          <tr className="border-b border-mist-border">
            <th scope="col" className="px-4 py-2.5 font-medium">{t("columns.unit")}</th>
            <th scope="col" className="px-4 py-2.5 font-medium">{t("columns.kind")}</th>
            <th scope="col" className="px-4 py-2.5 text-right font-medium">{t("columns.subunits")}</th>
            <th scope="col" className="px-4 py-2.5 text-right font-medium">{t("columns.headcount")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              className="border-b border-mist-border last:border-0 hover:bg-row-wash"
            >
              <td className="px-4 py-2.5">
                <Link
                  href={orgUnitHref(row.id)}
                  className="font-medium text-near-ink hover:underline"
                >
                  {row.name}
                </Link>
                <p className="text-xs tabular-nums text-soft-ink">
                  {[...(row.trail ?? []), row.externalId].join(" › ")}
                </p>
              </td>
              <td className="px-4 py-2.5 text-soft-ink">{t(`kind.${row.kind}`)}</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-soft-ink">
                {format.number(row.childCount)}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums">{format.number(row.headcount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function UnitSearchResults({ query }: { query: string }) {
  const t = await getTranslations("pages.dashboardOrgChart.units.search");
  const rows = await searchOrgUnits(query);
  if (rows.length === 0) {
    return (
      <EmptyState
        variant="filtered"
        icon={Building2}
        title={t("emptyTitle", { query })}
        description={t("emptyDescription")}
      />
    );
  }
  return (
    <section className="space-y-3">
      <p className="text-small text-soft-ink" role="status">
        {rows.length >= ORG_SEARCH_LIMIT
          ? t("resultsCapped", { count: ORG_SEARCH_LIMIT })
          : t("results", { count: rows.length })}
      </p>
      <UnitsTable rows={rows} />
    </section>
  );
}

/**
 * The structure view: search, or a unit with the units below it and the people
 * placed in it. A company can have hundreds of branches in one list, so the
 * search is how a unit is found by name or code.
 */
export async function OrgUnitsView({
  unitId,
  query,
  reach,
}: {
  unitId: string | null;
  query: string;
  /** Whether the viewer reads the whole chart or their own part of it. */
  reach: OrgChartOverview["reach"];
}) {
  const t = await getTranslations("pages.dashboardOrgChart.units");
  const search = (
    <OrgSearchForm
      id="org-chart-unit-search"
      label={t("search.label")}
      placeholder={t("search.placeholder")}
      query={query}
      clearHref={orgUnitHref(unitId)}
      hidden={{ view: "units", ...(unitId ? { unit: unitId } : {}) }}
    />
  );
  if (query.length >= 2) {
    return (
      <div className="space-y-5">
        {search}
        <UnitSearchResults query={query} />
      </div>
    );
  }
  return (
    <div className="space-y-5">
      {search}
      <UnitFocus unitId={unitId} reach={reach} />
    </div>
  );
}

async function UnitFocus({
  unitId,
  reach,
}: {
  unitId: string | null;
  reach: OrgChartOverview["reach"];
}) {
  const t = await getTranslations("pages.dashboardOrgChart.units");
  const allLabel = reach === "own" ? t("allOwn") : t("all");
  const tPeople = await getTranslations("pages.dashboardOrgChart.people");
  const focus = await getOrgUnitFocus(unitId);
  if (!focus) {
    return (
      <EmptyState
        variant="filtered"
        icon={Building2}
        title={t("notFoundTitle")}
        description={t("notFoundDescription")}
        action={{ href: orgUnitHref(null), label: allLabel }}
      />
    );
  }
  const { unit, trail, children, childrenTotal, people, peopleTotal } = focus;

  return (
    <div className="space-y-6">
      {unit ? (
        <div className="space-y-2">
          <nav aria-label={t("trail")}>
            <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-small text-soft-ink">
              <li>
                <Link href={orgUnitHref(null)} className="hover:text-near-ink hover:underline">
                  {allLabel}
                </Link>
              </li>
              {trail.map((ancestor) => (
                <li key={ancestor.id} className="inline-flex items-center gap-x-1">
                  <ChevronRight aria-hidden className="size-3.5 text-quiet-mist" />
                  <Link
                    href={orgUnitHref(ancestor.id)}
                    className="hover:text-near-ink hover:underline"
                  >
                    {ancestor.name}
                  </Link>
                </li>
              ))}
            </ol>
          </nav>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-lg font-semibold text-near-ink">{unit.name}</h2>
            <StatusPill tone="neutral" size="sm" dot={false}>
              {t(`kind.${unit.kind}`)}
            </StatusPill>
            {unit.active ? null : (
              <StatusPill tone="warning" size="sm">
                {t("inactive")}
              </StatusPill>
            )}
          </div>
          <p className="text-small text-soft-ink">
            {[
              t("headcount", { count: unit.headcount }),
              tPeople("employeeNumber", { id: unit.externalId }),
            ].join(" · ")}
          </p>
        </div>
      ) : null}

      {children.length > 0 ? (
        <section className="space-y-3">
          {unit ? (
            <h3 className="text-[15px] font-semibold text-near-ink">
              {t("subunits")}{" "}
              <span className="font-normal tabular-nums text-soft-ink">{childrenTotal}</span>
            </h3>
          ) : null}
          <UnitsTable rows={children} />
          {childrenTotal > children.length ? (
            <p className="text-small text-soft-ink">
              {t("listCapped", { shown: children.length, total: childrenTotal })}
            </p>
          ) : null}
        </section>
      ) : null}

      {unit ? (
        <section className="space-y-3">
          <h3 className="text-[15px] font-semibold text-near-ink">
            {t("peopleHere")}{" "}
            <span className="font-normal tabular-nums text-soft-ink">{peopleTotal}</span>
          </h3>
          {people.length > 0 ? (
            <>
              <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {people.map((person) => (
                  <li key={person.id} className="min-w-0">
                    <OrgPersonCard person={person} className="h-full" />
                  </li>
                ))}
              </ul>
              {peopleTotal > people.length ? (
                <p className="text-small text-soft-ink">
                  {tPeople("listCapped", { shown: people.length, total: peopleTotal })}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-small text-soft-ink">{t("noPeopleHere")}</p>
          )}
        </section>
      ) : null}
    </div>
  );
}
