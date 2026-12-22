"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/lib/notification-island/toast";

import { setJobConfidentialAction } from "./confidential-actions";

/**
 * Says that a job is confidential and whom it replaces, and lets a job editor
 * turn confidentiality on or off. Whoever can open a confidential job is meant
 * to know whom it replaces, so the name is shown wherever the job is.
 */
export function JobConfidentialControl({
  jobId,
  confidential,
  replaces,
  canEdit,
}: {
  jobId: string;
  confidential: boolean;
  /** The person on the org chart this job replaces, if it was opened as a replacement. */
  replaces: { name: string; externalId: string } | null;
  canEdit: boolean;
}) {
  const t = useTranslations("jobs.confidential");
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!confidential && !replaces && !canEdit) return null;

  const change = () =>
    new Promise<void>((resolve) => {
      startTransition(async () => {
        const result = await setJobConfidentialAction({ jobId, confidential: !confidential });
        if (!result.ok) {
          toast.error(t(`errors.${result.code}`));
        } else {
          toast.success(confidential ? t("lifted") : t("made"));
          setConfirming(false);
          router.refresh();
        }
        resolve();
      });
    });

  const action =
    "rounded-sm font-medium text-near-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-near-ink";

  return (
    <div className="space-y-1 text-[13px] text-soft-ink">
      {confidential ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <StatusPill tone="warning" size="sm" icon={Lock}>
            {t("badge")}
          </StatusPill>
          <span>{t("summary")}</span>
          {canEdit ? (
            <button type="button" className={action} onClick={() => setConfirming(true)}>
              {t("lift")}
            </button>
          ) : null}
        </p>
      ) : canEdit ? (
        <p>
          <button type="button" className={action} onClick={() => setConfirming(true)}>
            {t("make")}
          </button>
        </p>
      ) : null}
      {replaces ? (
        <p>
          {t("replaces")}{" "}
          <span className="font-medium text-near-ink">{replaces.name}</span>{" "}
          <span className="tabular-nums">{t("employeeNumber", { id: replaces.externalId })}</span>
        </p>
      ) : null}

      {canEdit ? (
        <ConfirmDialog
          open={confirming}
          onOpenChange={(next) => {
            if (!pending) setConfirming(next);
          }}
          tone="warning"
          icon={<Lock />}
          title={confidential ? t("liftTitle") : t("makeTitle")}
          description={confidential ? t("liftDescription") : t("makeDescription")}
          confirmLabel={confidential ? t("liftConfirm") : t("makeConfirm")}
          cancelLabel={t("cancel")}
          busy={pending}
          closeOnConfirm={false}
          onConfirm={change}
        />
      ) : null}
    </div>
  );
}
