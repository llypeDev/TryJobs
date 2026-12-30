"use client";

import { useMemo, useState } from "react";
import { XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import {
  ORG_LEVEL_TITLE_LIMIT,
  ORG_LEVEL_TITLE_MAX,
  countPeople,
  normalizeJobTitle,
  type OrgJobTitleUsage,
} from "./levels-shared";

/** Job titles listed before "and N more". */
const TITLES_SHOWN = 6;
const SUGGESTIONS_SHOWN = 4;

const lists = (rules: readonly string[], value: string) =>
  rules.some((rule) => normalizeJobTitle(rule) === normalizeJobTitle(value));

/** A list of job titles while someone edits it: the ones added and the text still in the box. */
export function useJobTitleRules(initial: readonly string[]) {
  const [rules, setRules] = useState<string[]>(() => [...initial]);
  const [typed, setTyped] = useState("");
  const full = rules.length >= ORG_LEVEL_TITLE_LIMIT;
  const withRule = (rule: string) =>
    !rule || full || lists(rules, rule) ? rules : [...rules, rule];
  return {
    rules,
    typed,
    setTyped,
    full,
    /** What to save. Text left in the box counts as a job title, so nobody loses what they typed. */
    all: withRule(typed.trim()),
    add: (rule: string) => {
      const value = rule.trim();
      if (!value || full) return;
      setRules(withRule(value));
      setTyped("");
    },
    remove: (rule: string) => setRules(rules.filter((other) => other !== rule)),
  };
}

/**
 * Picks job titles: the ones chosen, a box to add another, and what the typed
 * text could mean among the titles in use on the chart.
 */
export function JobTitleRulesField({
  id,
  label,
  help,
  field,
  titles,
  disabled,
}: {
  id: string;
  label: string;
  help: string;
  field: ReturnType<typeof useJobTitleRules>;
  /** Job titles in use on the chart. */
  titles: readonly OrgJobTitleUsage[];
  disabled?: boolean;
}) {
  const t = useTranslations("pages.dashboardOrgChart.levelEditor");
  const { rules, typed, full } = field;

  // Every title that starts with the typed text, then the titles that contain it.
  const suggestions = useMemo(() => {
    const start = typed.replaceAll("*", "").trim();
    const needle = normalizeJobTitle(start);
    if (needle.length < 2) return [];
    const startsWith = titles.filter((title) => normalizeJobTitle(title.title).startsWith(needle));
    return [
      ...(startsWith.length > 1
        ? [{ rule: `${start}*`, everyStart: true, people: countPeople(startsWith) }]
        : []),
      ...titles
        .filter((title) => normalizeJobTitle(title.title).includes(needle))
        .map((title) => ({ rule: title.title, everyStart: false, people: title.people })),
    ]
      .filter((option) => !lists(rules, option.rule))
      .slice(0, SUGGESTIONS_SHOWN);
  }, [rules, titles, typed]);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {rules.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {rules.map((rule) => (
            <li key={rule} className="min-w-0 max-w-full">
              <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-soft-kraft py-0.5 pl-2.5 pr-1 text-small text-near-ink">
                <span className="min-w-0 [overflow-wrap:anywhere]">{rule}</span>
                <button
                  type="button"
                  aria-label={t("removeTitleSr", { title: rule })}
                  disabled={disabled}
                  onClick={() => field.remove(rule)}
                  className="flex size-5 shrink-0 items-center justify-center rounded-full text-soft-ink hover:bg-row-wash hover:text-near-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink"
                >
                  <XIcon aria-hidden className="size-3" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <Input
          id={id}
          value={typed}
          maxLength={ORG_LEVEL_TITLE_MAX}
          autoComplete="off"
          placeholder={t("titlesPlaceholder")}
          aria-describedby={`${id}-help`}
          disabled={disabled || full}
          onChange={(event) => field.setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !typed.trim()) return;
            // Enter adds the job title; with the box empty it submits the form.
            event.preventDefault();
            field.add(typed);
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={disabled || !typed.trim() || full}
          onClick={() => field.add(typed)}
        >
          {t("addTitle")}
        </Button>
      </div>
      {suggestions.length > 0 ? (
        <ul
          aria-label={t("suggestions")}
          className="divide-y divide-hairline overflow-hidden rounded-[var(--radius-inner)] border border-mist-border"
        >
          {suggestions.map((option) => (
            <li key={option.rule}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => field.add(option.rule)}
                className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-small text-near-ink hover:bg-row-wash focus-visible:bg-row-wash focus-visible:outline-none"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {option.everyStart
                    ? t("everyStart", { start: option.rule.slice(0, -1) })
                    : option.rule}
                </span>
                <span className="shrink-0 text-caption tabular-nums text-soft-ink">
                  {t("people", { count: option.people })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p id={`${id}-help`} className="text-caption text-soft-ink">
        {help}
      </p>
    </div>
  );
}

/** Job titles with their counts, cut short with how many more there are. */
export function TitleList({
  titles,
  count = "people",
}: {
  titles: readonly OrgJobTitleUsage[];
  count?: "people" | "withTeam";
}) {
  const t = useTranslations("pages.dashboardOrgChart.levelEditor");
  const shown = titles.slice(0, TITLES_SHOWN);
  const names = shown.map((title) => `${title.title} (${title[count]})`).join(", ");
  return (
    <span className="[overflow-wrap:anywhere]">
      {titles.length > shown.length
        ? t("titlesAndMore", { titles: names, count: titles.length - shown.length })
        : names}
    </span>
  );
}
