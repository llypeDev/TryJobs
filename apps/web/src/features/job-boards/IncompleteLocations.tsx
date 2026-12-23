"use client";

import Link from "next/link";
import type { Route } from "next";
import { useFormatter, useTranslations } from "next-intl";

import type { FeedLocationPart } from "@/features/job-feeds/build";

/** The job form's field (`jobs.essentials`) that fills in each part of a location. */
const LOCATION_FIELD: Record<FeedLocationPart, string> = {
  city: "location",
  state: "region",
  country: "countryCode",
};

/** Jobs a site gets but, by default, does not show for free, with the fields to fill in. */
export function IncompleteLocations({
  name,
  jobs,
}: {
  /** The site's name. */
  name: string;
  jobs: { id: string; title: string; missing: FeedLocationPart[] }[];
}) {
  const t = useTranslations("features.jobBoards");
  const tJob = useTranslations("jobs.essentials");
  const format = useFormatter();
  if (jobs.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-medium text-soft-ink">{t("incompleteLocation", { count: jobs.length })}</p>
      <p className="text-xs text-soft-ink">{t("incompleteLocationHint", { name })}</p>
      <ul className="mt-1 space-y-0.5 text-xs text-soft-ink">
        {jobs.map((job) => (
          <li key={job.id}>
            <Link
              href={`/dashboard/jobs/${job.id}/edit` as Route}
              className="font-medium text-near-ink underline-offset-2 hover:underline"
            >
              {job.title}
            </Link>{" "}
            · {t("fillIn", { fields: format.list(job.missing.map((part) => tJob(LOCATION_FIELD[part])), { type: "conjunction" }) })}
          </li>
        ))}
      </ul>
    </div>
  );
}
