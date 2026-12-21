import Link from "next/link";
import type { Route } from "next";
import { Search, X } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { ORG_CHART_PATH } from "./href";

/**
 * The search box of an org chart view. A plain GET form, so a search is a URL:
 * it can be shared, and the back button returns to what was open before.
 */
export async function OrgSearchForm({
  id,
  label,
  placeholder,
  query,
  clearHref,
  hidden = {},
}: {
  id: string;
  label: string;
  placeholder: string;
  query: string;
  /** Where the clear button goes: the view as it was before the search. */
  clearHref: Route;
  /** Extra query parameters to keep, such as the view. */
  hidden?: Record<string, string>;
}) {
  const t = await getTranslations("pages.dashboardOrgChart.search");
  return (
    <form
      action={ORG_CHART_PATH}
      method="get"
      role="search"
      className="flex max-w-xl items-center gap-2"
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative flex-1">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-quiet-mist"
        />
        <Input
          id={id}
          name="q"
          type="search"
          defaultValue={query}
          placeholder={placeholder}
          maxLength={100}
          className="pl-9"
        />
      </div>
      <Button type="submit" variant="outline">
        {t("submit")}
      </Button>
      {query ? (
        <Button asChild variant="ghost" size="icon" aria-label={t("clear")}>
          <Link href={clearHref}>
            <X aria-hidden className="size-4" />
          </Link>
        </Button>
      ) : null}
    </form>
  );
}
