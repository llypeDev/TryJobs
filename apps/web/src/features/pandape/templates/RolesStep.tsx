"use client";

import Link from "next/link";
import type { Route } from "next";
import { useDeferredValue, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusPill } from "@/components/ui/status-pill";
import { foldTitle } from "@/features/job-templates/title";
import { ShortDate } from "@/lib/date-hydration";

import type { PandapeRoleView } from "./actions";
import type { PandapeRoleSource } from "./groups";
import { isRoleCovered, MAX_PANDAPE_ROLES, usedWithin, USE_PERIODS, type UsePeriod } from "./shared";
import { StepFooter } from "./StepFooter";

/** Which roles become templates: the vacancy models, and what past processes add to them. */
export function RolesStep({
  roles,
  selected,
  onSelect,
  onBack,
  onContinue,
}: {
  roles: readonly PandapeRoleView[];
  selected: ReadonlySet<string>;
  onSelect: (selected: ReadonlySet<string>) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const t = useTranslations("features.pandape.templates");
  const tImport = useTranslations("features.pandape.import");
  const tList = useTranslations("jobs.templates.list");
  const [source, setSource] = useState<PandapeRoleSource>(
    roles.some((role) => role.source === "model") ? "model" : "process",
  );
  const [period, setPeriod] = useState<UsePeriod>("months12");
  const [query, setQuery] = useState("");
  const search = useDeferredValue(query);

  const visible = useMemo(() => {
    const words = foldTitle(search).split(" ").filter(Boolean);
    return roles.filter((role) => {
      if (role.source !== source) return false;
      if (role.source === "process" && !usedWithin(role.lastUsedAt, period)) return false;
      const text = foldTitle(`${role.label} ${role.code ?? ""}`);
      return words.every((word) => text.includes(word));
    });
  }, [roles, source, period, search]);
  const selectable = visible.filter((role) => !role.templateId);
  const chosen = selectable.filter((role) => selected.has(role.key)).length;

  function select(keys: readonly string[], checked: boolean) {
    const next = new Set(selected);
    for (const key of keys) {
      if (checked) next.add(key);
      else next.delete(key);
    }
    if (next.size > MAX_PANDAPE_ROLES) toast.error(t("limit", { max: MAX_PANDAPE_ROLES }));
    else onSelect(next);
  }

  const count = (which: PandapeRoleSource) => roles.filter((role) => role.source === which).length;

  return (
    <Card className="gap-4 p-5">
      <div>
        <h2 className="text-base font-semibold text-near-ink">{t("selectTitle")}</h2>
        <p className="max-w-3xl text-sm text-soft-ink">{t("selectHelp")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl<PandapeRoleSource>
          aria-label={t("show")}
          className="w-full sm:w-96"
          value={source}
          onValueChange={setSource}
          options={[
            { value: "model", label: t("models", { count: count("model") }) },
            { value: "process", label: t("processes", { count: count("process") }) },
          ]}
        />
        {source === "process" ? (
          <Select value={period} onValueChange={(value) => setPeriod(value as UsePeriod)}>
            <SelectTrigger className="w-52" aria-label={t("period")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(USE_PERIODS) as UsePeriod[]).map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`periods.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <Input
          className="w-full sm:ml-auto sm:w-64"
          placeholder={t("search")}
          aria-label={t("search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="relative max-h-[max(14rem,calc(100dvh-24rem))] overflow-auto rounded-[var(--radius-lg)] border border-mist-border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-card text-left text-xs text-soft-ink">
            <tr>
              <th className="w-10 px-3 py-2">
                <Checkbox
                  aria-label={tImport("selectAll")}
                  disabled={selectable.length === 0}
                  checked={chosen === 0 ? false : chosen === selectable.length ? true : "indeterminate"}
                  onCheckedChange={() => select(selectable.map((role) => role.key), chosen < selectable.length)}
                />
              </th>
              <th className="px-3 py-2">{t("columns.role")}</th>
              <th className="px-3 py-2">{t("columns.origin")}</th>
              {source === "process" ? <th className="px-3 py-2">{t("columns.lastUsed")}</th> : null}
            </tr>
          </thead>
          <tbody>
            {visible.map((role) => (
              <tr key={role.key} className="border-t border-hairline">
                <td className="px-3 py-2">
                  <Checkbox
                    aria-label={role.label}
                    disabled={role.templateId !== null}
                    checked={selected.has(role.key)}
                    onCheckedChange={(value) => select([role.key], value === true)}
                  />
                </td>
                <td className="px-3 py-2 text-near-ink">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {role.label}
                    {role.templateId ? (
                      <Link
                        href={`/dashboard/jobs/templates/${role.templateId}` as Route}
                        className="text-xs text-primary underline-offset-2 hover:underline"
                      >
                        {t("outcomes.skipped")}
                      </Link>
                    ) : isRoleCovered(role) ? (
                      <StatusPill tone="neutral">{t(role.inLibrary ? "inLibrary" : "hasModel")}</StatusPill>
                    ) : null}
                  </span>
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-soft-ink">
                  {[
                    role.code ? tList("code", { code: role.code }) : null,
                    t(role.source === "model" ? "modelCount" : "processCount", { count: role.ids.length }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </td>
                {source === "process" ? (
                  <td className="px-3 py-2 whitespace-nowrap text-soft-ink">
                    {role.lastUsedAt ? <ShortDate value={role.lastUsedAt} /> : "—"}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 ? (
          <p className="border-t border-hairline px-3 py-8 text-center text-sm text-soft-ink">{t("noMatches")}</p>
        ) : null}
      </div>
      <StepFooter>
        <Button variant="outline" onClick={onBack}>
          {tImport("back")}
        </Button>
        <span className="ml-auto text-sm text-soft-ink" aria-live="polite">
          {t("selected", { count: selected.size })}
        </span>
        <Button onClick={onContinue} disabled={selected.size === 0}>
          {t("read")}
        </Button>
      </StepFooter>
    </Card>
  );
}
