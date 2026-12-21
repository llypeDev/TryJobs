"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Network } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/lib/notification-island/toast";

import { searchOrgUnitsAction, setJobOrgUnitAction } from "./actions";
import type { OrgUnitOption } from "./job-unit";

const unitLabel = (unit: OrgUnitOption) => [...unit.trail, unit.name].join(" › ");

/** Shows where a job sits on the org chart and lets job editors move it. */
export function JobOrgUnitControl({
  jobId,
  unit,
  canEdit,
}: {
  jobId: string;
  unit: OrgUnitOption | null;
  canEdit: boolean;
}) {
  const t = useTranslations("pages.dashboardOrgChart.jobUnit");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<OrgUnitOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [pending, startTransition] = useTransition();
  const latest = useRef(0);

  useEffect(() => {
    const term = query.trim();
    const request = ++latest.current;
    const timer = setTimeout(
      () => {
        if (term.length < 2) {
          setOptions([]);
          setSearching(false);
          return;
        }
        setSearching(true);
        void searchOrgUnitsAction(term)
          .then((found) => {
            if (latest.current === request) setOptions(found);
          })
          .catch(() => {
            if (latest.current === request) setOptions([]);
          })
          .finally(() => {
            if (latest.current === request) setSearching(false);
          });
      },
      term.length < 2 ? 0 : 250,
    );
    return () => clearTimeout(timer);
  }, [query]);

  const save = (unitId: string | null) => {
    startTransition(async () => {
      const result = await setJobOrgUnitAction({ jobId, unitId });
      if (!result.ok) {
        toast.error(t(`errors.${result.code}`));
        return;
      }
      toast.success(unitId ? t("saved") : t("cleared"));
      setOpen(false);
      setQuery("");
      router.refresh();
    });
  };

  if (!unit && !canEdit) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-soft-ink">
      <Network aria-hidden className="size-3.5 shrink-0" />
      <span>
        {t("label")}{" "}
        <span className="font-medium text-near-ink">{unit ? unitLabel(unit) : t("none")}</span>
      </span>
      {canEdit ? (
        <>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-sm font-medium text-near-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink"
          >
            {unit ? t("change") : t("choose")}
          </button>
          <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t("title")}</DialogTitle>
                <DialogDescription>{t("description")}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <Input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("searchPlaceholder")}
                  aria-label={t("searchLabel")}
                  maxLength={100}
                  autoFocus
                />
                <div aria-live="polite" className="min-h-24">
                  {options.length > 0 ? (
                    <ul className="max-h-72 space-y-1 overflow-y-auto">
                      {options.map((option) => (
                        <li key={option.id}>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => save(option.id)}
                            className="w-full rounded-[var(--radius-inner)] px-3 py-2 text-left transition-colors hover:bg-row-wash focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink disabled:opacity-50"
                          >
                            <span className="block text-body font-medium text-near-ink">
                              {option.name}
                            </span>
                            <span className="block text-caption text-soft-ink">
                              {[...option.trail, option.externalId].join(" › ")}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="px-1 py-2 text-small text-soft-ink">
                      {query.trim().length < 2
                        ? t("searchHint")
                        : searching
                          ? t("searching")
                          : t("noResults")}
                    </p>
                  )}
                </div>
              </div>
              <DialogFooter>
                {unit ? (
                  <Button variant="outline" disabled={pending} onClick={() => save(null)}>
                    {t("clear")}
                  </Button>
                ) : null}
                <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
                  {t("cancel")}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      ) : null}
    </div>
  );
}
