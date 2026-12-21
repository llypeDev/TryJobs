import Link from "next/link";
import type { Route } from "next";
import { Search, UserRound, X } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";

import {
  ORG_SEARCH_LIMIT,
  getOrgPeopleRoots,
  getOrgPersonFocus,
  listOrgLinkableMembers,
  searchOrgPeople,
  type OrgPersonCard as OrgPersonCardData,
} from "./data";
import { ORG_CHART_PATH, orgUnitHref } from "./href";
import { OrgPersonCard } from "./OrgPersonCard";
import { OrgPersonMemberLink } from "./OrgPersonMemberLink";

const grid = "grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3";

function Connector() {
  return <div aria-hidden className="mx-auto h-4 w-px bg-mist-border" />;
}

function SectionHeading({ title, hint }: { title: string; hint?: string }) {
  return (
    <div>
      <h2 className="text-[15px] font-semibold text-near-ink">{title}</h2>
      {hint ? <p className="text-small text-soft-ink">{hint}</p> : null}
    </div>
  );
}

function PeopleGrid({ people }: { people: OrgPersonCardData[] }) {
  return (
    <ul className={grid}>
      {people.map((person) => (
        <li key={person.id} className="min-w-0">
          <OrgPersonCard person={person} />
        </li>
      ))}
    </ul>
  );
}

/** The reporting-line view: search, the top of the chart, or one person in focus. */
export async function OrgPeopleView({
  personId,
  query,
  canLink,
}: {
  personId: string | null;
  query: string;
  /** The viewer may say which workspace member a person signs in as. */
  canLink: boolean;
}) {
  const t = await getTranslations("pages.dashboardOrgChart");
  const searching = query.length >= 2;

  return (
    <div className="space-y-5">
      <form
        action={ORG_CHART_PATH}
        method="get"
        role="search"
        className="flex max-w-xl items-center gap-2"
      >
        <label htmlFor="org-chart-search" className="sr-only">
          {t("search.label")}
        </label>
        <div className="relative flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-quiet-mist"
          />
          <Input
            id="org-chart-search"
            name="q"
            type="search"
            defaultValue={query}
            placeholder={t("search.placeholder")}
            maxLength={100}
            className="pl-9"
          />
        </div>
        <Button type="submit" variant="outline">
          {t("search.submit")}
        </Button>
        {query ? (
          <Button asChild variant="ghost" size="icon" aria-label={t("search.clear")}>
            <Link href={ORG_CHART_PATH as Route}>
              <X aria-hidden className="size-4" />
            </Link>
          </Button>
        ) : null}
      </form>

      {searching ? (
        <SearchResults query={query} />
      ) : personId ? (
        <PersonFocus personId={personId} canLink={canLink} />
      ) : (
        <ChartTop />
      )}
    </div>
  );
}

async function SearchResults({ query }: { query: string }) {
  const t = await getTranslations("pages.dashboardOrgChart.search");
  const people = await searchOrgPeople(query);
  if (people.length === 0) {
    return (
      <EmptyState
        variant="filtered"
        icon={UserRound}
        title={t("emptyTitle", { query })}
        description={t("emptyDescription")}
      />
    );
  }
  return (
    <section className="space-y-3">
      <p className="text-small text-soft-ink" role="status">
        {people.length >= ORG_SEARCH_LIMIT
          ? t("resultsCapped", { count: ORG_SEARCH_LIMIT })
          : t("results", { count: people.length })}
      </p>
      <PeopleGrid people={people} />
    </section>
  );
}

async function ChartTop() {
  const t = await getTranslations("pages.dashboardOrgChart.people");
  const roots = await getOrgPeopleRoots();
  return (
    <div className="space-y-7">
      {roots.leaders.length > 0 ? (
        <section className="space-y-3">
          <SectionHeading title={t("top")} hint={t("topDescription")} />
          <PeopleGrid people={roots.leaders} />
        </section>
      ) : null}
      {roots.unattachedTotal > 0 ? (
        <section className="space-y-3">
          <SectionHeading
            title={t("unattached")}
            hint={t("unattachedDescription", { count: roots.unattachedTotal })}
          />
          <PeopleGrid people={roots.unattached} />
          {roots.unattachedTotal > roots.unattached.length ? (
            <p className="text-small text-soft-ink">
              {t("listCapped", {
                shown: roots.unattached.length,
                total: roots.unattachedTotal,
              })}
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

async function PersonFocus({ personId, canLink }: { personId: string; canLink: boolean }) {
  const t = await getTranslations("pages.dashboardOrgChart.people");
  const tLink = await getTranslations("pages.dashboardOrgChart.link");
  const [focus, members] = await Promise.all([
    getOrgPersonFocus(personId),
    canLink ? listOrgLinkableMembers() : null,
  ]);
  if (!focus) {
    return (
      <EmptyState
        variant="filtered"
        icon={UserRound}
        title={t("notFoundTitle")}
        description={t("notFoundDescription")}
        action={{ href: ORG_CHART_PATH as Route, label: t("backToTop") }}
      />
    );
  }
  const { person, member, chain, reports, reportsTotal } = focus;
  return (
    <div className="space-y-7">
      <section aria-label={t("reportingLine")} className="mx-auto w-full max-w-md">
        <ol>
          {chain.map((manager) => (
            <li key={manager.id}>
              <OrgPersonCard person={manager} />
              <Connector />
            </li>
          ))}
          <li>
            <OrgPersonCard person={person} focused />
          </li>
        </ol>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-small text-soft-ink">
          {member && !members ? <span>{tLink("signsInAs", { name: member.name })}</span> : <span />}
          {person.unitId ? (
            <Link
              href={orgUnitHref(person.unitId)}
              className="font-medium hover:text-near-ink hover:underline"
            >
              {t("viewUnit")}
            </Link>
          ) : null}
        </div>
        {members ? (
          <OrgPersonMemberLink personId={person.id} current={member} members={members} />
        ) : null}
        {reportsTotal > 0 ? <Connector /> : null}
      </section>

      <section className="space-y-3 border-t border-mist-border pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-near-ink">
            {t("directReports")}{" "}
            <span className="font-normal tabular-nums text-soft-ink">{reportsTotal}</span>
          </h2>
          {chain.length > 0 ? (
            <Link
              href={ORG_CHART_PATH as Route}
              className="text-small font-medium text-soft-ink hover:text-near-ink hover:underline"
            >
              {t("backToTop")}
            </Link>
          ) : null}
        </div>
        {reports.length > 0 ? (
          <>
            <PeopleGrid people={reports} />
            {reportsTotal > reports.length ? (
              <p className="text-small text-soft-ink">
                {t("listCapped", { shown: reports.length, total: reportsTotal })}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-small text-soft-ink">{t("noReports", { name: person.name })}</p>
        )}
      </section>
    </div>
  );
}
