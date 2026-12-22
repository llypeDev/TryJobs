import Link from "next/link";
import type { Route } from "next";
import { Tags, UserRound } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/ui/empty-state";
import { StatusPill } from "@/components/ui/status-pill";
import { cn } from "@/lib/utils";

import {
  ORG_SEARCH_LIMIT,
  getOrgPeopleRoots,
  getOrgPersonFocus,
  getOrgTagFilters,
  listOrgLinkableMembers,
  listOrgPeopleByTag,
  searchOrgPeople,
  type OrgChartOverview,
  type OrgPersonCard as OrgPersonCardData,
} from "./data";
import { ORG_CHART_PATH, orgPersonHref, orgTagHref, orgUnitHref } from "./href";
import { OrgPersonCard } from "./OrgPersonCard";
import { OrgPersonMemberLink } from "./OrgPersonMemberLink";
import { OrgPersonReplacementControl } from "./OrgPersonReplacementControl";
import { OrgPersonTagsControl } from "./OrgPersonTagsControl";
import { OrgSearchForm } from "./OrgSearchForm";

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
  tagId,
  query,
  canLink,
  reach,
}: {
  personId: string | null;
  /** Show the people who carry this tag instead of the chart. */
  tagId: string | null;
  query: string;
  /** The viewer may say which workspace member a person signs in as. */
  canLink: boolean;
  /** Whether the viewer reads the whole chart or their own part of it. */
  reach: OrgChartOverview["reach"];
}) {
  const t = await getTranslations("pages.dashboardOrgChart");
  const searching = query.length >= 2;

  return (
    <div className="space-y-5">
      <OrgSearchForm
        id="org-chart-search"
        label={t("search.label")}
        placeholder={t("search.placeholder")}
        query={query}
        clearHref={(personId ? orgPersonHref(personId) : ORG_CHART_PATH) as Route}
        hidden={personId ? { person: personId } : {}}
      />

      {searching ? (
        <SearchResults query={query} />
      ) : tagId ? (
        <TaggedPeople tagId={tagId} />
      ) : personId ? (
        <PersonFocus personId={personId} canLink={canLink} />
      ) : (
        <ChartTop reach={reach} />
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

/**
 * The tags in use among the people the viewer may act on, as links that list
 * who carries each one. Renders nothing for a viewer who sees no tags.
 */
async function TagFilters({ activeTagId }: { activeTagId: string | null }) {
  const t = await getTranslations("pages.dashboardOrgChart.tags");
  const usage = await getOrgTagFilters();
  if (usage.length === 0) return null;
  return (
    <nav aria-label={t("filterLabel")} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 flex items-center gap-1.5 text-small text-soft-ink">
        <Tags aria-hidden className="size-3.5" />
        {t("filterLabel")}
      </span>
      {usage.map((tag) => {
        const active = tag.id === activeTagId;
        return (
          <Link
            key={tag.id}
            href={active ? (ORG_CHART_PATH as Route) : orgTagHref(tag.id)}
            aria-current={active ? "true" : undefined}
            className={cn(
              "rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink",
              active ? "ring-2 ring-near-ink" : "hover:opacity-80",
            )}
          >
            <StatusPill tone={tag.tone} size="md">
              {tag.name}
              <span className="tabular-nums opacity-70">{tag.peopleCount}</span>
            </StatusPill>
          </Link>
        );
      })}
    </nav>
  );
}

async function TaggedPeople({ tagId }: { tagId: string }) {
  const t = await getTranslations("pages.dashboardOrgChart.tags");
  const tPeople = await getTranslations("pages.dashboardOrgChart.people");
  const result = await listOrgPeopleByTag(tagId);
  if (!result) {
    return (
      <EmptyState
        variant="filtered"
        icon={Tags}
        title={t("filterEmptyTitle")}
        description={t("filterEmptyDescription")}
        action={{ href: ORG_CHART_PATH as Route, label: tPeople("backToTop") }}
      />
    );
  }
  return (
    <div className="space-y-5">
      <TagFilters activeTagId={tagId} />
      <section className="space-y-3">
        <SectionHeading
          title={t("filterTitle", { name: result.tag.name, count: result.total })}
          hint={result.tag.description ?? undefined}
        />
        <PeopleGrid people={result.people} />
        {result.total > result.people.length ? (
          <p className="text-small text-soft-ink">
            {tPeople("listCapped", { shown: result.people.length, total: result.total })}
          </p>
        ) : null}
      </section>
    </div>
  );
}

async function ChartTop({ reach }: { reach: OrgChartOverview["reach"] }) {
  const t = await getTranslations("pages.dashboardOrgChart.people");
  const roots = await getOrgPeopleRoots();
  const own = reach === "own";
  return (
    <div className="space-y-7">
      <TagFilters activeTagId={null} />
      {roots.leaders.length > 0 ? (
        <section className="space-y-3">
          <SectionHeading
            title={own ? t("topOwn") : t("top")}
            hint={own ? t("topOwnDescription") : t("topDescription")}
          />
          <PeopleGrid people={roots.leaders} />
        </section>
      ) : null}
      {roots.unattachedTotal > 0 ? (
        <section className="space-y-3">
          <SectionHeading
            title={t("unattached")}
            hint={
              own
                ? t("unattachedOwnDescription", { count: roots.unattachedTotal })
                : t("unattachedDescription", { count: roots.unattachedTotal })
            }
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
  const {
    person,
    member,
    chain,
    reports,
    reportsTotal,
    canTag,
    assignableTags,
    canReplace,
    replacements,
  } = focus;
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
        {canTag ? (
          <OrgPersonTagsControl
            personId={person.id}
            personName={person.name}
            tags={person.tags}
            options={assignableTags}
          />
        ) : null}
        {canReplace || replacements.length > 0 ? (
          <OrgPersonReplacementControl
            personId={person.id}
            personName={person.name}
            jobTitle={person.jobTitle}
            canOpen={canReplace}
            replacements={replacements}
          />
        ) : null}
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
