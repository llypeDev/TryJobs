"use client";

import { useId, useState, useTransition } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FieldBox, fieldBoxControlClassName } from "@/components/ui/field-box";

import { JobTemplateCombobox } from "./JobTemplateCombobox";
import { suggestJobTemplate, type JobTemplateOption } from "./shared";

/**
 * The first field of a new job: which template it starts from. Choosing one
 * reloads the form with the template's content, after asking when something was
 * already typed.
 */
export function JobTemplatePicker({
  options,
  selectedId,
  dirty,
  onlyTitleTyped,
  title,
}: {
  options: readonly JobTemplateOption[];
  selectedId: string | null;
  /** Something was typed since the form opened. */
  dirty: boolean;
  /** And that was the title, which a suggested template says again. */
  onlyTitleTyped: boolean;
  /** The job title as typed, to point at a template of the same role. */
  title: string;
}) {
  const t = useTranslations("jobs.templates.picker");
  const id = useId();
  const router = useRouter();
  const [loading, startLoading] = useTransition();
  // undefined: nothing to confirm. null: back to a blank job.
  const [asking, setAsking] = useState<string | null | undefined>(undefined);
  const suggestion = selectedId ? null : suggestJobTemplate(options, { title });

  function open(templateId: string | null) {
    setAsking(undefined);
    startLoading(() => {
      router.push(
        (templateId ? `/dashboard/jobs/new?template=${templateId}` : "/dashboard/jobs/new") as Route,
      );
    });
  }

  function choose(templateId: string | null) {
    if (dirty) setAsking(templateId);
    else open(templateId);
  }

  return (
    <>
      <FieldBox
        label={t("label")}
        htmlFor={id}
        hint={
          loading ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 aria-hidden className="size-3.5 animate-spin" />
              {t("loading")}
            </span>
          ) : suggestion ? (
            <span className="inline-flex flex-wrap items-center gap-x-1.5">
              {t("suggestion", { name: suggestion.name })}
              <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => (onlyTitleTyped ? open(suggestion.id) : choose(suggestion.id))}>
                {t("useSuggestion")}
              </Button>
            </span>
          ) : selectedId ? (
            t("applied")
          ) : (
            t("hint")
          )
        }
      >
        <JobTemplateCombobox
          id={id}
          options={options}
          value={selectedId}
          onChange={choose}
          disabled={loading}
          className={fieldBoxControlClassName}
        />
      </FieldBox>
      <ConfirmDialog
        open={asking !== undefined}
        onOpenChange={(next) => (next ? null : setAsking(undefined))}
        tone="warning"
        title={t("replaceTitle")}
        description={asking === null ? t("clearDescription") : t("replaceDescription")}
        confirmLabel={asking === null ? t("clearConfirm") : t("replaceConfirm")}
        cancelLabel={t("cancel")}
        onConfirm={() => open(asking ?? null)}
      />
    </>
  );
}
