import Link from "next/link";
import { Users } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { getAvatarColor, getInitials } from "@/lib/avatar";
import { cn } from "@/lib/utils";

import type { OrgPersonCard as OrgPersonCardData } from "./data";
import { orgPersonHref } from "./href";
import { OrgTagPills } from "./OrgTagPills";

/** The part of a place that differs from the one the reader is looking at. */
function placeBeyond(place: readonly string[], near: readonly string[]): readonly string[] {
  let shared = 0;
  while (shared < place.length - 1 && place[shared] === near[shared]) shared += 1;
  return place.slice(shared);
}

/**
 * One person on the chart: who they are, where they sit and how many people
 * report to them. A link unless it is the person the page is focused on.
 */
export async function OrgPersonCard({
  person,
  focused = false,
  near = [],
  className,
}: {
  person: OrgPersonCardData;
  focused?: boolean;
  /**
   * Where the person or unit the list belongs to sits. The card leaves out the
   * branch they share, which would only repeat on every card of the list.
   */
  near?: readonly string[];
  className?: string;
}) {
  const t = await getTranslations("pages.dashboardOrgChart.people");
  const place = placeBeyond(person.place, near);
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
        <span className="block text-body font-medium leading-snug text-near-ink [overflow-wrap:anywhere]">
          {person.name}
        </span>
        <span className="block text-small leading-snug text-soft-ink [overflow-wrap:anywhere]">
          {person.jobTitle ?? "—"}
        </span>
        <span className="mt-0.5 block text-caption leading-snug text-soft-ink [overflow-wrap:anywhere]">
          {[
            ...(place.length > 0 ? place : [t("noUnit")]),
            t("employeeNumber", { id: person.externalId }),
          ].join(" · ")}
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
