"use client";

import { useId, useState, useTransition } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/lib/notification-island/toast";

import { saveJobAsTemplateAction } from "./actions";
import { MAX_ROLE_CODE, MAX_TEMPLATE_NAME } from "./shared";

/** Keeps a job in the template library under a name. */
export function SaveAsTemplateDialog({
  open,
  onOpenChange,
  jobId,
  jobTitle,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string;
  jobTitle: string;
}) {
  const t = useTranslations("jobs.templates.saveAs");
  const ids = useId();
  const router = useRouter();
  const [name, setName] = useState(jobTitle);
  const [roleCode, setRoleCode] = useState("");
  const [includeStages, setIncludeStages] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, startSaving] = useTransition();

  function save() {
    setError(null);
    startSaving(async () => {
      const result = await saveJobAsTemplateAction({ jobId, name, roleCode, includeStages });
      if (!result.success) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      toast.success(t("saved"), {
        action: {
          label: t("open"),
          onClick: () => router.push(`/dashboard/jobs/templates/${result.templateId}` as Route),
        },
      });
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? null : onOpenChange(next))}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-name`}>{t("name")}</Label>
            <Input
              id={`${ids}-name`}
              value={name}
              maxLength={MAX_TEMPLATE_NAME}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${ids}-error` : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
            />
            {error ? (
              <p id={`${ids}-error`} role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-code`}>{t("roleCode")}</Label>
            <Input
              id={`${ids}-code`}
              value={roleCode}
              maxLength={MAX_ROLE_CODE}
              onChange={(event) => setRoleCode(event.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor={`${ids}-stages`}>{t("includeStages")}</Label>
            <Switch id={`${ids}-stages`} checked={includeStages} onCheckedChange={setIncludeStages} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button onClick={save} disabled={busy || name.trim() === ""}>
            {t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
