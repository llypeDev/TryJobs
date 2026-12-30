"use client";

import { useTranslations } from "next-intl";

import { Callout } from "@/components/ui/callout";
import { Checkbox } from "@/components/ui/checkbox";

import type { LoadAccessReview, PersonLine } from "./access-shared";

const GROUPS = ["leaving", "returning", "invitations"] as const;

/** Whether the load has accounts or invitations to change. */
export const changesAccess = (review: LoadAccessReview) =>
  GROUPS.some((group) => review[group].length > 0);

const nameOf = ({ name, jobTitle }: PersonLine) => (jobTitle ? `${name} (${jobTitle})` : name);

/** Before a load: whose access it takes and gives back, and whether to do it. */
export function LoadAccessChoice({
  review,
  checked,
  onChange,
  disabled,
}: {
  review: LoadAccessReview;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
}) {
  const t = useTranslations("pages.dashboardOrgChart.importDialog.access");
  return (
    <>
      {review.incomplete ? (
        <Callout tone="warning">
          <p>{t("incomplete")}</p>
        </Callout>
      ) : null}
      {changesAccess(review) ? (
        <div className="space-y-3 rounded-[var(--radius-inner)] border border-mist-border p-3">
          <label className="flex cursor-pointer items-start gap-2.5">
            <Checkbox
              checked={checked}
              disabled={disabled}
              onCheckedChange={(value) => onChange(value === true)}
              className="mt-0.5"
            />
            <span className="min-w-0">
              <span className="block text-small font-medium text-near-ink">{t("label")}</span>
              <span className="mt-0.5 block text-caption text-soft-ink">{t("help")}</span>
            </span>
          </label>
          <div className="max-h-44 space-y-2.5 overflow-y-auto">
            {GROUPS.filter((group) => review[group].length > 0).map((group) => (
              <div key={group}>
                <p className="text-caption font-medium text-near-ink">
                  {t(group, { count: review[group].length })}
                </p>
                <ul className="mt-0.5 space-y-0.5 text-caption text-soft-ink">
                  {review[group].map((person, index) => (
                    <li key={index} className="[overflow-wrap:anywhere]">
                      {nameOf(person)}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {review.locked.length > 0 ? (
        <p className="text-caption text-soft-ink">
          {t("locked", { names: review.locked.map(nameOf).join(", ") })}
        </p>
      ) : null}
    </>
  );
}
