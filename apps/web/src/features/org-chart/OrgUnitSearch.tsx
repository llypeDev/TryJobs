"use client";

import { useTranslations } from "next-intl";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { searchOrgUnitsAction } from "./actions";
import type { OrgUnitOption } from "./job-unit";
import { useChartSearch } from "./use-chart-search";

/** Find a unit by name or code and pick it. */
export function OrgUnitSearch({
  id,
  onPick,
  disabled = false,
  autoFocus = false,
  invalid = false,
  suggestions = [],
  listClassName,
}: {
  id?: string;
  onPick: (unit: OrgUnitOption) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  invalid?: boolean;
  /** Units to pick from before there is a term to search for. */
  suggestions?: OrgUnitOption[];
  listClassName?: string;
}) {
  const t = useTranslations("pages.dashboardOrgChart.jobUnit");
  const { query, setQuery, results, status } = useChartSearch(searchOrgUnitsAction);
  const options = status === "tooShort" ? suggestions : results;
  return (
    <div className="space-y-2">
      <Input
        id={id}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        // Picking is the way out of this field: Enter must not send the form around it.
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
        placeholder={t("searchPlaceholder")}
        aria-label={id ? undefined : t("searchLabel")}
        aria-invalid={invalid || undefined}
        maxLength={100}
        autoFocus={autoFocus}
        disabled={disabled}
      />
      <div aria-live="polite">
        {options.length > 0 ? (
          <ul className={cn("max-h-72 space-y-1 overflow-y-auto", listClassName)}>
            {options.map((option) => (
              <li key={option.id}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onPick(option)}
                  className="w-full rounded-[var(--radius-inner)] px-3 py-2 text-left transition-colors hover:bg-row-wash focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-near-ink disabled:opacity-50"
                >
                  <span className="block text-body font-medium text-near-ink [overflow-wrap:anywhere]">
                    {option.name}
                  </span>
                  <span className="block text-caption text-soft-ink [overflow-wrap:anywhere]">
                    {[...option.trail, option.externalId].join(" › ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-caption text-soft-ink">
            {status === "tooShort"
              ? t("searchHint")
              : status === "searching"
                ? t("searching")
                : t("noResults")}
          </p>
        )}
      </div>
    </div>
  );
}
