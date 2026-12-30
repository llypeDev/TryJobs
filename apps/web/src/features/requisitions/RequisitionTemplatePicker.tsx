"use client";

import { ChevronRight, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { JobTemplateCombobox } from "@/features/job-templates/JobTemplateCombobox";
import { suggestJobTemplate, type JobTemplateOption } from "@/features/job-templates/shared";

import type { RequisitionTemplate } from "./form-values";

/** The job template a requisition starts from, and the description it brings, to read before asking. */
export function RequisitionTemplatePicker({
  id,
  options,
  value,
  loadingId,
  role,
  onChoose,
}: {
  id: string;
  options: readonly JobTemplateOption[];
  value: RequisitionTemplate | null;
  /** The template chosen a moment ago, while its content arrives. */
  loadingId: string | null;
  /** What was typed so far, to point at the template of the same role. */
  role: { title: string; department: string };
  onChoose: (templateId: string | null) => void;
}) {
  const t = useTranslations("features.requisitions.form");
  const tPicker = useTranslations("jobs.templates.picker");
  const suggestion = value || loadingId ? null : suggestJobTemplate(options, role);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{tPicker("label")}</Label>
      <JobTemplateCombobox
        id={id}
        options={options}
        value={loadingId ?? value?.id ?? null}
        onChange={onChoose}
      />
      <p aria-live="polite" className="text-xs text-soft-ink">
        {loadingId ? (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 aria-hidden className="size-3.5 animate-spin motion-reduce:animate-none" />
            {tPicker("loading")}
          </span>
        ) : suggestion ? (
          <>
            {tPicker("suggestion", { name: suggestion.name })}{" "}
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs"
              onClick={() => {
                onChoose(suggestion.id);
                // The button leaves with the suggestion; the keyboard stays on the field.
                document.getElementById(id)?.focus();
              }}
            >
              {tPicker("useSuggestion")}
            </Button>
          </>
        ) : value ? (
          t("templateApplied")
        ) : (
          t("templateHint")
        )}
      </p>
      {value && value.preview.length > 0 ? (
        <details className="group rounded-[var(--radius-inner)] border border-mist-border bg-card-inset">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-[var(--radius-inner)] px-3 py-2 text-xs font-medium text-near-ink outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              aria-hidden
              className="size-3.5 shrink-0 text-soft-ink transition-transform group-open:rotate-90 motion-reduce:transition-none"
            />
            {t("templatePreview")}
          </summary>
          <div className="space-y-3 border-t border-mist-border px-3 py-2.5 text-near-ink">
            {value.preview.map(({ title, html }, index) => (
              <div key={index} className="space-y-1 text-[13px]">
                {title ? <p className="font-semibold">{title}</p> : null}
                <div className="career-prose prose-job" dangerouslySetInnerHTML={{ __html: html }} />
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
