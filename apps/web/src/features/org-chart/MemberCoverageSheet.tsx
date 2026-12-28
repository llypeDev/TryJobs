"use client";

import { useCallback, useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, Network, Plus, UserRound, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { DrawerLayout } from "@/features/candidates/DrawerLayout";
import { toast } from "@/lib/notification-island/toast";

import {
  addMemberCoverageAction,
  getMemberCoverageAction,
  removeMemberCoverageAction,
  searchCoverageTargetsAction,
} from "./coverage-actions";
import {
  ORG_COVERAGE_LIMIT,
  type MemberCoverage,
  type OrgCoverageActionResult,
  type OrgCoverageEntry,
  type OrgCoverageFailure,
  type OrgCoverageTarget,
} from "./coverage-shared";
import { useChartSearch } from "./use-chart-search";

type Translator = ReturnType<typeof useTranslations>;

const KIND_ICON = { person: UserRound, unit: Building2 } as const;

/** "Regional manager · 13 branches · 240 people" */
function describe(t: Translator, target: OrgCoverageTarget): string {
  return [
    target.detail,
    target.branches > 0 ? t("branches", { count: target.branches }) : null,
    t("people", { count: target.people }),
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The part of the org chart a member serves: whom they look after, a search to
 * add someone or somewhere, and what is no longer on the chart. Each change is
 * saved as it is made.
 */
export function MemberCoverageSheet({
  member,
  open,
  onOpenChange,
}: {
  member: { id: string; name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("features.workspaces.memberCoverage");
  return (
    <Sheet open={open} onOpenChange={onOpenChange} mobilePresentation="bottom-on-mobile">
      <DrawerLayout
        title={t("title", { name: member.name })}
        description={t("description")}
        className="sm:max-w-lg"
      >
        <CoverageEditor memberId={member.id} />
      </DrawerLayout>
    </Sheet>
  );
}

/** Mounted only while the sheet is open, so it always starts from what is saved. */
function CoverageEditor({ memberId }: { memberId: string }) {
  const t = useTranslations("features.workspaces.memberCoverage");
  const router = useRouter();
  const [coverage, setCoverage] = useState<
    MemberCoverage | OrgCoverageFailure | "loading" | "failed"
  >("loading");
  const [pending, startTransition] = useTransition();

  const load = useCallback(
    () => getMemberCoverageAction(memberId).catch(() => "failed" as const),
    [memberId],
  );
  useEffect(() => {
    let closed = false;
    void load().then((result) => {
      if (!closed) setCoverage(result);
    });
    return () => {
      closed = true;
    };
  }, [load]);

  if (coverage === "loading") {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-16 w-full" />
        <span className="sr-only">{t("loading")}</span>
      </div>
    );
  }
  if (coverage === "failed") {
    return (
      <Callout tone="warning">
        <p>{t("loadFailed")}</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-2"
          onClick={() => {
            setCoverage("loading");
            void load().then(setCoverage);
          }}
        >
          {t("retry")}
        </Button>
      </Callout>
    );
  }
  if (!coverage.ok) {
    return <Callout tone="warning">{coverage.message ?? t(`errors.${coverage.code}`)}</Callout>;
  }

  const change = (action: () => Promise<OrgCoverageActionResult>) => {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(
          result.message ?? t(`errors.${result.code}`, { count: ORG_COVERAGE_LIMIT }),
        );
      }
      // Read again either way: a refusal often means the screen was out of date.
      setCoverage(await load());
      router.refresh();
    });
  };

  const { entries, person, jobAccess, lockedReason } = coverage;
  const locked = lockedReason !== null;
  const servedIds = new Set(entries.flatMap((entry) => (entry.target ? [entry.target.id] : [])));

  return (
    <div className="space-y-5">
      {person === undefined ? null : (
        <p className="flex items-start gap-2 text-small text-soft-ink">
          <Network aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span className="[overflow-wrap:anywhere]">
            {person === null
              ? t("offChart")
              : !person.active
                ? t("leftChart", { name: person.name })
                : person.jobTitle
                  ? t("onChartWithTitle", { name: person.name, jobTitle: person.jobTitle })
                  : t("onChart", { name: person.name })}
          </span>
        </p>
      )}
      {locked ? (
        <Callout>{lockedReason}</Callout>
      ) : jobAccess === "unit" ? null : (
        <Callout>{t("roleNotLimited")}</Callout>
      )}

      {locked ? null : (
        <CoverageSearch
          servedIds={servedIds}
          disabled={pending}
          onAdd={(target) =>
            change(() =>
              addMemberCoverageAction({ memberId, kind: target.kind, targetId: target.id }),
            )
          }
        />
      )}

      <section className="space-y-2">
        <h3 className="text-small font-medium text-near-ink">
          {t("serves", { count: entries.length })}
        </h3>
        {entries.length > 0 ? (
          <ul className="space-y-2">
            {entries.map((entry) => (
              <CoverageRow
                key={entry.id}
                entry={entry}
                disabled={pending}
                onRemove={
                  locked ? null : () => change(() => removeMemberCoverageAction(entry.id))
                }
              />
            ))}
          </ul>
        ) : (
          <p className="text-small text-soft-ink">
            {jobAccess !== "unit"
              ? t("empty")
              : person === null || person?.active === false
                ? t("emptyOffChart")
                : t("emptyOnChart")}
          </p>
        )}
      </section>
    </div>
  );
}

function CoverageRow({
  entry,
  disabled,
  onRemove,
}: {
  entry: OrgCoverageEntry;
  disabled: boolean;
  /** Null when the viewer may not change this member. */
  onRemove: (() => void) | null;
}) {
  const t = useTranslations("features.workspaces.memberCoverage");
  const { target, gone } = entry;
  const Icon = target ? KIND_ICON[target.kind] : Network;
  const name = target?.name ?? (gone ? t("goneUnknown") : t("outside"));
  // What sits outside the viewer's part of the chart is not theirs to take back.
  const removable = onRemove && (target || gone);
  return (
    <li className="flex items-start gap-3 rounded-[var(--radius-inner)] border border-mist-border bg-card py-2.5 pr-2 pl-3.5">
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-soft-ink" />
      <div className="min-w-0 flex-1">
        <p className="text-body font-medium text-near-ink [overflow-wrap:anywhere]">{name}</p>
        {target && !gone ? (
          <p className="text-caption text-soft-ink [overflow-wrap:anywhere]">
            {describe(t, target)}
          </p>
        ) : null}
        {gone ? <p className="mt-0.5 text-caption text-warning">{t("gone")}</p> : null}
      </div>
      {removable ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          onClick={onRemove}
          aria-label={t("remove", { name })}
          title={t("remove", { name })}
          className="text-soft-ink hover:text-near-ink"
        >
          <X />
        </Button>
      ) : null}
    </li>
  );
}

function CoverageSearch({
  servedIds,
  disabled,
  onAdd,
}: {
  servedIds: ReadonlySet<string>;
  disabled: boolean;
  onAdd: (target: OrgCoverageTarget) => void;
}) {
  const t = useTranslations("features.workspaces.memberCoverage");
  const fieldId = useId();
  const { query, setQuery, results, status } = useChartSearch(searchCoverageTargetsAction);
  return (
    <div className="space-y-2">
      <Label htmlFor={fieldId}>{t("addLabel")}</Label>
      <Input
        id={fieldId}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("searchPlaceholder")}
        aria-describedby={`${fieldId}-help`}
        maxLength={100}
      />
      <p id={`${fieldId}-help`} className="text-caption text-soft-ink">
        {t("addHelp")}
      </p>
      <div aria-live="polite">
        {results.length > 0 ? (
          <ul className="max-h-72 space-y-1 overflow-y-auto rounded-[var(--radius-inner)] border border-mist-border bg-card-inset p-1">
            {results.map((target) => {
              const Icon = KIND_ICON[target.kind];
              const served = servedIds.has(target.id);
              return (
                <li key={target.id}>
                  <button
                    type="button"
                    disabled={disabled || served}
                    onClick={() => onAdd(target)}
                    className="flex w-full items-start gap-3 rounded-[10px] px-2.5 py-2 text-left transition-colors enabled:hover:bg-row-wash focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-near-ink"
                  >
                    <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-soft-ink" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-medium text-near-ink [overflow-wrap:anywhere]">
                        {target.name}
                      </span>
                      <span className="block text-caption text-soft-ink [overflow-wrap:anywhere]">
                        {describe(t, target)}
                      </span>
                    </span>
                    {served ? (
                      <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-caption text-soft-ink">
                        <Check aria-hidden className="size-3.5" />
                        {t("alreadyServed")}
                      </span>
                    ) : (
                      <Plus aria-hidden className="mt-0.5 size-4 shrink-0 text-soft-ink" />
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
  );
}
