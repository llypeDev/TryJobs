"use client";

import { useState } from "react";
import { Network } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { OrgUnitOption } from "@/features/org-chart/job-unit";
import { OrgUnitSearch } from "@/features/org-chart/OrgUnitSearch";

/** Where on the org chart a requisition is: the chosen unit, or the search that finds one. */
export function RequisitionUnitPicker({
  id,
  value,
  onChange,
  homes,
  required,
  missing,
}: {
  id: string;
  value: OrgUnitOption | null;
  onChange: (unit: OrgUnitOption | null) => void;
  /** The member's own units, offered before they type. */
  homes: OrgUnitOption[];
  required: boolean;
  /** The form was sent without the unit it needs. */
  missing: boolean;
}) {
  const t = useTranslations("features.requisitions.form");
  const [changing, setChanging] = useState(false);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("unit")}</Label>
      {value && !changing ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-inner)] border border-mist-border bg-card-inset py-2 pr-2 pl-3">
          <Network aria-hidden className="size-4 shrink-0 text-soft-ink" />
          <div className="min-w-0 flex-1 basis-48">
            <p className="text-sm font-medium text-near-ink [overflow-wrap:anywhere]">
              {value.name}
            </p>
            <p className="text-xs text-soft-ink [overflow-wrap:anywhere]">
              {[...value.trail, value.externalId].join(" › ")}
            </p>
          </div>
          <div className="flex gap-1">
            {required ? null : (
              <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>
                {t("unitRemove")}
              </Button>
            )}
            <Button
              id={id}
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setChanging(true)}
            >
              {t("unitChange")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <OrgUnitSearch
            id={id}
            autoFocus={changing}
            invalid={missing}
            suggestions={homes.filter((unit) => unit.id !== value?.id)}
            listClassName="max-h-48 rounded-[var(--radius-inner)] border border-mist-border p-1"
            onPick={(unit) => {
              onChange(unit);
              setChanging(false);
            }}
          />
          {value ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => setChanging(false)}>
              {t("unitKeep", { name: value.name })}
            </Button>
          ) : null}
        </>
      )}
      <p
        role={missing ? "alert" : undefined}
        className={missing ? "text-xs text-destructive" : "text-xs text-soft-ink"}
      >
        {missing ? t("unitRequired") : t("unitHelp")}
      </p>
    </div>
  );
}
