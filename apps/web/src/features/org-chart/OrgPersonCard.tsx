import Link from "next/link";
import { Users } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { getAvatarColor, getInitials } from "@/lib/avatar";
import { cn } from "@/lib/utils";

import type { OrgPersonCard as OrgPersonCardData } from "./data";
import { orgPersonHref } from "./href";
import { OrgTagPills } from "./OrgTagPills";

/**
 * One person on the chart: who they are, where they sit and how many people
 * report to them. A link unless it is the person the page is focused on.
 */
export async function OrgPersonCard({
  person,
  focused = false,
  className,
}: {
  person: OrgPersonCardData;
  focused?: boolean;
  className?: string;
}) {
  const t = await getTranslations("pages.dashboardOrgChart.people");
  const body = (
    <>
      <span
        aria-hidden
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-medium text-white",
          getAvatarColor(person.name),
        )}
      >
        {getInitials(person.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-medium text-near-ink">
          {person.name}
        </span>
        <span className="block truncate text-small text-soft-ink">
          {person.jobTitle ?? "—"}
        </span>
        <span className="mt-0.5 block truncate text-caption text-quiet-mist">
          {[person.unitName ?? t("noUnit"), t("employeeNumber", { id: person.externalId })].join(" · ")}
        </span>
        {/* Present only for a viewer who may see this person's tags. The one in focus lists them in full below. */}
        {focused ? null : <OrgTagPills tags={person.tags} max={2} className="mt-1.5" />}
      </span>
      {person.reportCount > 0 ? (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-soft-kraft px-2 py-0.5 text-caption font-medium tabular-nums text-soft-ink">
          <Users aria-hidden className="size-3" />
          <span aria-hidden>{person.reportCount}</span>
          <span className="sr-only">{t("reports", { count: person.reportCount })}</span>
        </span>
      ) : null}
    </>
  );
  const frame =
    "flex items-center gap-3 rounded-[var(--radius-inner)] border bg-card px-3.5 py-3 text-left";
  if (focused) {
    return (
      <div
        aria-current="true"
        className={cn(frame, "border-near-ink shadow-[var(--shadow-card)]", className)}
      >
        {body}
      </div>
    );
  }
  return (
    <Link
      href={orgPersonHref(person.id)}
      className={cn(
        frame,
        "border-mist-border transition-colors hover:border-quiet-mist hover:bg-row-wash focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink",
        className,
      )}
    >
      {body}
    </Link>
  );
}
