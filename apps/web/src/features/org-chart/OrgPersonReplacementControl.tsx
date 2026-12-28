"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { Lock, UserRoundX } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { JobStatusBadge } from "@/components/ui/StatusBadge";
import { TemplateChoice, useTemplateChoice } from "@/features/job-templates/TemplateChoice";
import { toast } from "@/lib/notification-island/toast";

import type { OrgPersonReplacement } from "./data";
import { openConfidentialReplacementAction } from "./replacement-actions";

/**
 * Open the confidential replacement of the person in focus, and see the ones
 * already under way. Rendered for a viewer who may open one, or who can open
 * one of the jobs: the person never sees this about themself.
 */
export function OrgPersonReplacementControl({
  personId,
  personName,
  jobTitle,
  canOpen,
  replacements,
}: {
  personId: string;
  personName: string;
  jobTitle: string | null;
  canOpen: boolean;
  replacements: OrgPersonReplacement[];
}) {
  const t = useTranslations("pages.dashboardOrgChart.replacement");
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const template = useTemplateChoice({ title: jobTitle });

  const open = () =>
    new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await openConfidentialReplacementAction({
          personId,
          templateId: template.selectedId,
        });
        if (!result.ok) {
          toast.error(t(`errors.${result.code}`));
          resolve();
          return;
        }
        toast.success(t("opened"));
        setConfirming(false);
        router.push(`/dashboard/jobs/${result.jobId}/edit` as Route);
        resolve();
      });
    });

  return (
    <div className="rounded-[var(--radius-inner)] border border-mist-border bg-card px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h3 className="flex items-center gap-1.5 text-small font-medium text-near-ink">
          <UserRoundX aria-hidden className="size-3.5 text-soft-ink" />
          {t("title")}
        </h3>
        {canOpen ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={template.loading}
            onClick={() => template.load(() => setConfirming(true))}
          >
            <Lock />
            {t("open")}
          </Button>
        ) : null}
      </div>

      {replacements.length > 0 ? (
        <ul className="mt-2 space-y-1.5">
          {replacements.map((job) => (
            <li key={job.jobId} className="flex flex-wrap items-center gap-2 text-small">
              <Link
                href={`/dashboard/jobs/${job.jobId}` as Route}
                className="min-w-0 font-medium break-words text-near-ink hover:underline"
              >
                {job.title}
              </Link>
              <JobStatusBadge status={job.status} />
              {job.confidential ? (
                <span className="inline-flex items-center gap-1 text-caption text-soft-ink">
                  <Lock aria-hidden className="size-3" />
                  {t("confidential")}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-small text-soft-ink">{t("none")}</p>
      )}
      <p className="mt-2 text-caption text-soft-ink">{t("privacy", { name: personName })}</p>

      <ConfirmDialog
        open={confirming}
        onOpenChange={(next) => {
          if (!pending) setConfirming(next);
        }}
        tone="warning"
        size="lg"
        icon={<Lock />}
        title={t("confirmTitle", { name: personName })}
        description={
          jobTitle
            ? t("confirmDescription", { jobTitle })
            : t("confirmDescriptionNoTitle")
        }
        confirmLabel={t("confirm")}
        cancelLabel={t("cancel")}
        busy={pending}
        closeOnConfirm={false}
        onConfirm={open}
      >
        <ul className="list-disc space-y-1 pl-5 text-small text-soft-ink">
          <li>{t("pointTeam")}</li>
          <li>{t("pointPublic")}</li>
          <li>{t("pointQuiet")}</li>
        </ul>
        {template.options.length > 0 ? (
          <div className="mt-4 text-left">
            <TemplateChoice choice={template} disabled={pending} />
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
