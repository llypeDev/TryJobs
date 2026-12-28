"use client";

import type { FormEvent } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MAX_TEMPLATE_STAGE_NAME } from "@/features/job-templates/stages";
import { DepartmentCombobox } from "@/features/jobs/DepartmentCombobox";

import { PANDAPE_STAGE_KINDS } from "../shared";
import type { FolderChoice } from "./stages";
import { StepFooter } from "./StepFooter";

/** One decision per Pandapé stage name, for every template of the import, and their department. */
export function StagesStep({
  templates,
  choices,
  onChoice,
  unreadable,
  departments,
  onBack,
  onCreate,
}: {
  /** How many templates will be created. */
  templates: number;
  choices: readonly FolderChoice[];
  onChoice: (key: string, change: Partial<Pick<FolderChoice, "name" | "kind">>) => void;
  /** Roles this key could not read. */
  unreadable: readonly string[];
  departments: string[];
  onBack: () => void;
  onCreate: (department: string | null) => void;
}) {
  const t = useTranslations("features.pandape.templates");
  const tImport = useTranslations("features.pandape.import");
  const tKind = useTranslations("features.pandape.stageKinds");
  const unnamed = choices.some((choice) => choice.kind !== "skip" && !choice.name.trim());

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const department = new FormData(event.currentTarget).get("department");
    onCreate(typeof department === "string" && department.trim() ? department : null);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {unreadable.length > 0 ? (
        <Callout tone="warning" title={t("unreadableTitle", { count: unreadable.length })}>
          <p>{t("unreadableHelp")}</p>
          <details className="mt-1">
            <summary className="cursor-pointer underline-offset-2 hover:underline">{t("showList")}</summary>
            <p className="mt-1 max-h-32 overflow-auto">{unreadable.join("; ")}</p>
          </details>
        </Callout>
      ) : null}
      <Card className="gap-4 p-5">
        <div>
          <h2 className="text-base font-semibold text-near-ink">{t("stagesTitle")}</h2>
          <p className="max-w-3xl text-sm text-soft-ink">
            {choices.length > 0 ? t("stagesHelp") : t("noStages")}
          </p>
        </div>
        {choices.length > 0 ? (
          <div className="relative max-h-[max(14rem,calc(100dvh-28rem))] overflow-auto rounded-[var(--radius-lg)] border border-mist-border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-card text-left text-xs text-soft-ink">
                <tr>
                  <th className="px-3 py-2">{t("columns.stage")}</th>
                  <th className="px-3 py-2 text-right">{t("columns.uses")}</th>
                  <th className="px-3 py-2">{tImport("columns.kind")}</th>
                </tr>
              </thead>
              <tbody>
                {choices.map((choice) => (
                  <tr key={choice.key} className="border-t border-hairline">
                    <td className="min-w-56 px-3 py-1.5">
                      <Input
                        value={choice.name}
                        maxLength={MAX_TEMPLATE_STAGE_NAME}
                        disabled={choice.kind === "skip"}
                        aria-label={t("stageName", { stage: choice.key })}
                        aria-invalid={choice.kind !== "skip" && !choice.name.trim()}
                        className="h-9"
                        onChange={(event) => onChoice(choice.key, { name: event.target.value })}
                      />
                    </td>
                    <td className="px-3 py-1.5 text-right text-soft-ink tabular-nums">{choice.uses}</td>
                    <td className="px-3 py-1.5">
                      <Select
                        value={choice.kind}
                        onValueChange={(value) => onChoice(choice.key, { kind: value as FolderChoice["kind"] })}
                      >
                        <SelectTrigger className="h-9 w-52" aria-label={tImport("kindFor", { folder: choice.name })}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PANDAPE_STAGE_KINDS.map((kind) => (
                            <SelectItem key={kind} value={kind}>
                              {tKind(kind)}
                            </SelectItem>
                          ))}
                          <SelectItem value="skip">{t("skip")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Label htmlFor="templates-department">{t("department")}</Label>
          <div className="w-full sm:w-72">
            <DepartmentCombobox id="templates-department" name="department" departments={departments} />
          </div>
          <p className="text-xs text-soft-ink">{t("departmentHelp")}</p>
        </div>
        <StepFooter>
          <Button type="button" variant="outline" onClick={onBack}>
            {tImport("back")}
          </Button>
          <Button type="submit" disabled={templates === 0 || unnamed}>
            {t("create", { count: templates })}
          </Button>
        </StepFooter>
      </Card>
    </form>
  );
}
