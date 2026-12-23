import Link from "next/link";
import type { Route } from "next";
import { ArrowLeft, ArrowRight, Tags, UserRound } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusPill } from "@/components/ui/status-pill";
import { getAvatarColor, getInitials } from "@/lib/avatar";
import { cn } from "@/lib/utils";

import {
  ORG_SEARCH_LIMIT,
  getOrgPeopleRoots,
  getOrgPersonFocus,
  getOrgTagFilters,
  listOrgLinkableMembers,
  listOrgPeopleByLevel,
  listOrgPeopleByTag,
  searchOrgPeople,
  type OrgChartOverview,
  type OrgLevelSection,
  type OrgPersonCard as OrgPersonCardData,
} from "./data";
import {
  ORG_CHART_PATH,
  orgLevelHref,
  orgPersonHref,
  orgTagHref,
  orgUnitHref,
} from "./href";
import { OrgPersonCard } from "./OrgPersonCard";
import { OrgPersonMemberLink } from "./OrgPersonMemberLink";
import { OrgPersonReplacementControl } from "./OrgPersonReplacementControl";
import { OrgPersonTagsControl } from "./OrgPersonTagsControl";
import { OrgSearchForm } from "./OrgSearchForm";

const grid = "grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3";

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
          <OrgPersonCard person={person} className="h-full" />
        </li>
      ))}
    </ul>
  );
}

/** The reporting-line view: search, the top of the chart, one level, or one person in focus. */
export async function OrgPeopleView({
  personId,
  levelId,
  page,
  tagId,
  query,
  canLink,
  reach,
}: {
  personId: string | null;
  /** Show everyone on this level instead of the top of the chart, from page `page`. */
  levelId: string | null;
  page: number;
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
      ) : levelId ? (
        <LevelPeople levelId={levelId} page={page} />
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

/**
 * The levels the workspace defined, top first: a rung per level, named on the
 * left, with its people beside it.
 */
async function LevelLadder({ levels }: { levels: OrgLevelSection[] }) {
  const t = await getTranslations("pages.dashboardOrgChart.levels");
  return (
    <ol aria-label={t("ladder")}>
      {levels.map((level, index) => {
        const last = index === levels.length - 1;
        return (
          <li
            key={level.id}
            className="relative grid gap-x-6 gap-y-3 pb-7 pl-6 last:pb-0 lg:grid-cols-[11rem_minmax(0,1fr)]"
          >
            {/* The mark of each rung, and the line down to the next one. */}
            <span
              aria-hidden
              className={cn(
                "absolute left-0 top-1.5 size-[11px] rounded-full border-2",
                index === 0 ? "border-near-ink bg-near-ink" : "border-quiet-mist",
              )}
            />
            {last ? null : (
              <span
                aria-hidden
                className="absolute -bottom-0.5 left-[5px] top-[21px] w-px bg-mist-border"
              />
            )}
            <div className="lg:pt-0.5">
              <h2 className="text-[15px] font-semibold leading-snug text-near-ink [overflow-wrap:anywhere]">
                {level.name}
              </h2>
              <p className="text-small tabular-nums text-soft-ink">
                {t("people", { count: level.total })}
              </p>
            </div>
            <div className="min-w-0 space-y-2.5">
              <PeopleGrid people={level.people} />
              {level.total > level.people.length ? (
                <Link
                  href={orgLevelHref(level.id)}
                  aria-label={t("seeAllOf", { count: level.total, name: level.name })}
                  className="inline-flex items-center gap-1 rounded text-small font-medium text-soft-ink hover:text-near-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink"
                >
                  {t("seeAll", { count: level.total })}
                  <ArrowRight aria-hidden className="size-3.5" />
                </Link>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Everyone on one level, a page at a time. */
async function LevelPeople({ levelId, page }: { levelId: string; page: number }) {
  const t = await getTranslations("pages.dashboardOrgChart.levels");
  const tPeople = await getTranslations("pages.dashboardOrgChart.people");
  const result = await listOrgPeopleByLevel(levelId, page);
  if (!result) {
    return (
      <EmptyState
        variant="filtered"
        icon={UserRound}
        title={t("notFoundTitle")}
        description={t("notFoundDescription")}
        action={{ href: ORG_CHART_PATH as Route, label: tPeople("backToTop") }}
      />
    );
  }
  const { level, people, total, pages } = result;
  return (
    <section className="space-y-3">
      <BackToTop />
      <SectionHeading title={level.name} hint={t("people", { count: total })} />
      {people.length > 0 ? (
        <PeopleGrid people={people} />
      ) : (
        <p className="text-small text-soft-ink">{t("nobody")}</p>
      )}
      {pages > 1 ? (
        <nav
          aria-label={t("pages")}
          className="flex flex-wrap items-center justify-between gap-3 pt-1"
        >
          <PageLink
            href={result.page > 1 ? orgLevelHref(level.id, result.page - 1) : null}
            label={t("previousPage")}
            icon="before"
          />
          <span className="text-small tabular-nums text-soft-ink">
            {t("pageOf", { page: result.page, pages })}
          </span>
          <PageLink
            href={result.page < pages ? orgLevelHref(level.id, result.page + 1) : null}
            label={t("nextPage")}
            icon="after"
          />
        </nav>
      ) : null}
    </section>
  );
}

function PageLink({
  href,
  label,
  icon,
}: {
  href: Route | null;
  label: string;
  icon: "before" | "after";
}) {
  const content = (
    <>
      {icon === "before" ? <ArrowLeft aria-hidden /> : null}
      {label}
      {icon === "after" ? <ArrowRight aria-hidden /> : null}
    </>
  );
  return href ? (
    <Button asChild variant="outline" size="sm">
      <Link href={href}>{content}</Link>
    </Button>
  ) : (
    <Button type="button" variant="outline" size="sm" disabled>
      {content}
    </Button>
  );
}

async function BackToTop() {
  const t = await getTranslations("pages.dashboardOrgChart.people");
  return (
    <Link
      href={ORG_CHART_PATH as Route}
      className="inline-flex items-center gap-1 rounded text-small font-medium text-soft-ink hover:text-near-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink"
    >
      <ArrowLeft aria-hidden className="size-3.5" />
      {t("backToTop")}
    </Link>
  );
}

async function ChartTop({ reach }: { reach: OrgChartOverview["reach"] }) {
  const t = await getTranslations("pages.dashboardOrgChart.people");
  const tLevels = await getTranslations("pages.dashboardOrgChart.levels");
  const roots = await getOrgPeopleRoots();
  const own = reach === "own";
  const hasLevels = roots.levels.length > 0;
  const leaders =
    roots.leaders.length > 0 ? (
      <section className="space-y-3">
        <SectionHeading
          title={own ? t("topOwn") : hasLevels ? t("noManagerAbove") : t("top")}
          hint={
            own
              ? t("topOwnDescription")
              : hasLevels
                ? t("noManagerAboveDescription")
                : t("topDescription")
          }
        />
        <PeopleGrid people={roots.leaders} />
      </section>
    ) : null;
  return (
    <div className="space-y-7">
      <TagFilters activeTagId={null} />
      {/* On the whole chart, a team with nobody above it is usually a gap in the HR
          data, so it comes after the levels. In a member's own part it is their team. */}
      {own || !hasLevels ? leaders : null}
      {hasLevels ? <LevelLadder levels={roots.levels} /> : null}
      {roots.outsideLevels > 0 ? (
        <p className="border-t border-mist-border pt-4 text-small text-soft-ink">
          {tLevels("outside", { count: roots.outsideLevels })}
        </p>
      ) : null}
      {own || !hasLevels ? null : leaders}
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

/**
 * The managers above someone, top of the company first, one short line each: a
 * reporting line can be seven people deep, and the person and their team are
 * what the page is about.
 */
function ReportingLine({ chain }: { chain: OrgPersonCardData[] }) {
  return (
    <ol>
      {chain.map((manager) => (
        <li key={manager.id} className="relative">
          {/* Down to the next person: the last one ends at the card in focus. */}
          <span
            aria-hidden
            className="absolute -bottom-1 left-[21px] top-[36px] w-px bg-mist-border"
          />
          <Link
            href={orgPersonHref(manager.id)}
            className="group flex items-start gap-2.5 rounded-[var(--radius-inner)] px-2 py-1.5 hover:bg-row-wash focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink"
          >
            <span
              aria-hidden
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-medium text-white",
                getAvatarColor(manager.name),
              )}
            >
              {getInitials(manager.name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-small font-medium leading-tight text-near-ink group-hover:underline [overflow-wrap:anywhere]">
                {manager.name}
              </span>
              <span className="block text-caption leading-tight text-soft-ink [overflow-wrap:anywhere]">
                {manager.jobTitle ?? "—"}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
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
    <div className="grid items-start gap-x-7 gap-y-6 lg:grid-cols-[22.5rem_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3">
        <BackToTop />
        <section aria-label={t("reportingLine")}>
          {chain.length > 0 ? <ReportingLine chain={chain} /> : null}
          <OrgPersonCard person={person} focused className={chain.length > 0 ? "mt-1.5" : undefined} />
        </section>
        {person.unitId || (member && !members) ? (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-small text-soft-ink">
            {member && !members ? <span>{tLink("signsInAs", { name: member.name })}</span> : null}
            {person.unitId ? (
              <Link
                href={orgUnitHref(person.unitId)}
                className="font-medium hover:text-near-ink hover:underline"
              >
                {t("viewUnit")}
              </Link>
            ) : null}
          </div>
        ) : null}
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
      </div>

      <section className="min-w-0 space-y-3">
        <h2 className="text-[15px] font-semibold text-near-ink">
          {t("directReports")}{" "}
          <span className="font-normal tabular-nums text-soft-ink">{reportsTotal}</span>
        </h2>
        {reports.length > 0 ? (
          <>
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {reports.map((report) => (
                <li key={report.id} className="min-w-0">
                  <OrgPersonCard person={report} near={person.place} className="h-full" />
                </li>
              ))}
            </ul>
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
