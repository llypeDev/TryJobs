import type { Route } from "next";

export const ORG_CHART_PATH = "/dashboard/org-chart";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A query value that is safe to compare with a uuid column, or null. */
export function orgChartId(value: string | string[] | undefined): string | null {
  return typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null;
}

export function orgPersonHref(personId: string): Route {
  return `${ORG_CHART_PATH}?person=${personId}` as Route;
}

export function orgTagHref(tagId: string): Route {
  return `${ORG_CHART_PATH}?tag=${tagId}` as Route;
}

/** Everyone on one level of the chart, a page at a time. */
export function orgLevelHref(levelId: string, page = 1): Route {
  const query = new URLSearchParams({ level: levelId });
  if (page > 1) query.set("page", String(page));
  return `${ORG_CHART_PATH}?${query}` as Route;
}

export const ORG_TAGS_HREF = `${ORG_CHART_PATH}?view=tags` as Route;
export const ORG_LEVELS_HREF = `${ORG_CHART_PATH}?view=levels` as Route;

export function orgUnitHref(unitId: string | null): Route {
  return (unitId ? `${ORG_CHART_PATH}?view=units&unit=${unitId}` : `${ORG_CHART_PATH}?view=units`) as Route;
}
