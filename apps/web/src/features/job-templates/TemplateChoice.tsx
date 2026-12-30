"use client";

import { useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";

import { Label } from "@/components/ui/label";

import { listJobTemplateOptionsAction } from "./actions";
import { JobTemplateCombobox } from "./JobTemplateCombobox";
import { suggestJobTemplate, type JobTemplateOption } from "./shared";

export type TemplateChoiceState = {
  options: JobTemplateOption[];
  selectedId: string | null;
  select: (templateId: string | null) => void;
  loading: boolean;
  /** Reads the library, preselects a template, then calls back with the options. */
  load: (then: (options: JobTemplateOption[]) => void) => void;
};

/**
 * The template for a job that is created without going through the job form
 * (from a requisition, or as a replacement). The library is read only when the
 * dialog opens. The template chosen before comes selected, or else the one of
 * the same role.
 */
export function useTemplateChoice(role: {
  title: string | null | undefined;
  department?: string | null;
  /** The one chosen before, such as on the requisition. */
  templateId?: string | null;
}): TemplateChoiceState {
  const [options, setOptions] = useState<JobTemplateOption[]>([]);
  const [selectedId, select] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();

  return {
    options,
    selectedId,
    select,
    loading,
    load(then) {
      startLoading(async () => {
        // The template is optional: a failed read never stops the job from being created.
        const read = await listJobTemplateOptionsAction().catch(() => []);
        setOptions(read);
        const chosen = read.find((option) => option.id === role.templateId);
        select((chosen ?? suggestJobTemplate(read, role))?.id ?? null);
        then(read);
      });
    },
  };
}

export function TemplateChoice({
  choice,
  disabled,
}: {
  choice: TemplateChoiceState;
  disabled?: boolean;
}) {
  const t = useTranslations("jobs.templates.picker");
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("label")}</Label>
      <JobTemplateCombobox
        id={id}
        options={choice.options}
        value={choice.selectedId}
        onChange={choice.select}
        disabled={disabled}
      />
      <p className="text-xs text-soft-ink">{t("choiceHint")}</p>
    </div>
  );
}
