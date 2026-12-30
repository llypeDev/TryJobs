"use client";

import { useId, useState } from "react";
import { CheckIcon, DownloadIcon, PlusIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  listWaitingInviteesAction,
  searchInviteesAction,
} from "@/features/org-chart/invitee-actions";
import type { InviteChart, Invitee } from "@/features/org-chart/invitees-shared";
import { useChartSearch } from "@/features/org-chart/use-chart-search";
import { spreadsheetDelimiter, toSafeCsv } from "@/lib/csv";
import { toast } from "@/lib/notification-island/toast";

/** Up to this many people can be put on the list at once, to type the emails right there. */
const ADD_LIMIT = 50;

/** "Store manager · Store 12 · 0012345" */
export const describeInvitee = ({ jobTitle, place, employeeNumber }: Invitee): string =>
  [jobTitle, ...place, employeeNumber].filter(Boolean).join(" · ");

function download(name: string, csv: string) {
  // The mark tells spreadsheet programs the text is UTF-8.
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, "-")}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Picks people to invite off the org chart: one by one, or everyone whose job
 * title suggests a role and who has no account, on the list or in a spreadsheet
 * to fill in.
 */
export function InviteFromChart({
  chart,
  roleName,
  listedIds,
  disabled,
  onAdd,
}: {
  chart: InviteChart;
  roleName: (key: string) => string;
  /** People on the list already. */
  listedIds: ReadonlySet<string>;
  disabled: boolean;
  onAdd: (people: Invitee[]) => void;
}) {
  const t = useTranslations("features.workspaces.inviteTeammatesSheet.chart");
  const tColumns = useTranslations("features.workspaces.inviteTeammatesSheet.columns");
  const locale = useLocale();
  const fieldId = useId();
  const { query, setQuery, results, status } = useChartSearch(searchInviteesAction);
  const [loading, setLoading] = useState(false);

  /** The people waiting for a role, or null after saying they could not be read. */
  const readWaiting = async (role: string): Promise<Invitee[] | null> => {
    setLoading(true);
    const people = await listWaitingInviteesAction(role).catch(() => null);
    setLoading(false);
    if (!people) toast.error(t("failed"));
    return people;
  };

  const addWaiting = async (role: string) => {
    const people = await readWaiting(role);
    if (people) onAdd(people);
  };

  const downloadWaiting = async (role: string) => {
    const people = await readWaiting(role);
    if (!people) return;
    const columns = ["employeeNumber", "name", "jobTitle", "unit", "role", "email"] as const;
    const rows = people.map((person) => [
      person.employeeNumber,
      person.name,
      person.jobTitle ?? "",
      person.place.join(" › "),
      roleName(role),
      person.email ?? "",
    ]);
    download(
      roleName(role),
      toSafeCsv([columns.map((column) => tColumns(column)), ...rows], spreadsheetDelimiter(locale)),
    );
  };

  return (
    <section className="space-y-4 rounded-lg border bg-muted/20 p-3">
      <div className="space-y-2">
        <Label htmlFor={fieldId}>{t("search")}</Label>
        <Input
          id={fieldId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("searchPlaceholder")}
          maxLength={100}
          disabled={disabled}
          className="bg-background"
        />
        <div aria-live="polite">
          {results.length > 0 ? (
            <ul className="max-h-60 space-y-1 overflow-y-auto rounded-[var(--radius-inner)] border border-mist-border bg-card-inset p-1">
              {results.map((person) => {
                const listed = listedIds.has(person.id);
                const already = person.taken ? t(person.taken) : listed ? t("listed") : null;
                return (
                  <li key={person.id}>
                    <button
                      type="button"
                      disabled={disabled || already !== null}
                      onClick={() => onAdd([person])}
                      className="flex w-full items-start gap-3 rounded-[10px] px-2.5 py-2 text-left transition-colors enabled:hover:bg-row-wash focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-near-ink"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-small font-medium text-near-ink [overflow-wrap:anywhere]">
                          {person.name}
                        </span>
                        <span className="block text-caption text-soft-ink [overflow-wrap:anywhere]">
                          {describeInvitee(person)}
                        </span>
                      </span>
                      {already ? (
                        <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-caption text-soft-ink">
                          <CheckIcon aria-hidden className="size-3.5" />
                          {already}
                        </span>
                      ) : (
                        <PlusIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-soft-ink" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : status === "tooShort" ? null : (
            <p className="text-small text-soft-ink">
              {status === "searching" ? t("searching") : t("noResults")}
            </p>
          )}
        </div>
      </div>

      {chart.waiting.length > 0 ? (
        <div className="space-y-1.5">
          <h3 className="text-small font-medium text-near-ink">{t("waiting")}</h3>
          <ul className="space-y-1.5">
            {chart.waiting.map(({ role, people }) => (
              <li key={role} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="min-w-0 text-small text-near-ink [overflow-wrap:anywhere]">
                  {roleName(role)}{" "}
                  <span className="text-soft-ink tabular-nums">{t("people", { count: people })}</span>
                </p>
                <div className="flex shrink-0 gap-1">
                  {people <= ADD_LIMIT ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={disabled || loading}
                      aria-label={t("addFor", { role: roleName(role) })}
                      onClick={() => void addWaiting(role)}
                    >
                      <PlusIcon className="size-4" />
                      {t("add")}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={loading}
                    aria-label={t("downloadFor", { role: roleName(role) })}
                    onClick={() => void downloadWaiting(role)}
                  >
                    <DownloadIcon className="size-4" />
                    {t("download")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-caption text-soft-ink">{t("waitingHelp")}</p>
        </div>
      ) : null}
    </section>
  );
}
