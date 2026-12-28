"use client";

import { useState, useTransition } from "react";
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
import { toast } from "@/lib/notification-island/toast";

import { setJobOrgUnitAction } from "./actions";
import type { OrgUnitOption } from "./job-unit";
import { OrgUnitSearch } from "./OrgUnitSearch";
import { orgUnitLabel } from "./unit-label";

/** Shows where a job sits on the org chart and lets job editors move it. */
export function JobOrgUnitControl({
  jobId,
  unit,
  canEdit,
  canClear,
}: {
  jobId: string;
  unit: OrgUnitOption | null;
  canEdit: boolean;
  /** False for a member limited to their own unit: they move a job inside it, never out of the chart. */
  canClear: boolean;
}) {
  const t = useTranslations("pages.dashboardOrgChart.jobUnit");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const save = (unitId: string | null) => {
    startTransition(async () => {
      const result = await setJobOrgUnitAction({ jobId, unitId });
      if (!result.ok) {
        toast.error(t(`errors.${result.code}`));
        return;
      }
      toast.success(unitId ? t("saved") : t("cleared"));
      setOpen(false);
      router.refresh();
    });
  };

  if (!unit && !canEdit) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-soft-ink">
      <Network aria-hidden className="size-3.5 shrink-0" />
      <span>
        {t("label")}{" "}
        <span className="font-medium text-near-ink">{unit ? orgUnitLabel(unit) : t("none")}</span>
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
              <div className="min-h-32">
                <OrgUnitSearch autoFocus disabled={pending} onPick={(option) => save(option.id)} />
              </div>
              <DialogFooter>
                {unit && canClear ? (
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
