"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";

import type { OrgImportSummary } from "@tryjobs/db";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { ORG_SNAPSHOT_WARNINGS, type OrgSnapshotWarning } from "./snapshot";

const ERROR_CODES = [
  "unauthorized",
  "forbidden",
  "demo",
  "invalid_json",
  "too_large",
  "invalid",
  "empty",
  "duplicate_unit_id",
  "duplicate_person_id",
] as const;
type ErrorCode = (typeof ERROR_CODES)[number] | "unknown";

type Picked = { name: string; text: string; units: number; people: number };
type Failure = { code: ErrorCode; detail?: string };

const isErrorCode = (value: unknown): value is (typeof ERROR_CODES)[number] =>
  (ERROR_CODES as readonly unknown[]).includes(value);

const lengthOf = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

/** Opens the import dialog: pick the JSON file, see what it holds, load it. */
export function OrgChartImportButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  const t = useTranslations("pages.dashboardOrgChart.importDialog");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [summary, setSummary] = useState<OrgImportSummary | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setPicked(null);
    setFailure(null);
    setSummary(null);
    setBusy(false);
  };

  const pick = async (file: File | undefined) => {
    setFailure(null);
    setSummary(null);
    setPicked(null);
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const record =
        parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
      setPicked({
        name: file.name,
        text,
        units: lengthOf(record.units),
        people: lengthOf(record.people),
      });
    } catch {
      setFailure({ code: "invalid_json" });
    }
  };

  const submit = async () => {
    if (!picked) return;
    setBusy(true);
    setFailure(null);
    try {
      const response = await fetch("/api/org-chart/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: picked.text,
      });
      const body: unknown = await response.json().catch(() => null);
      const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
      if (!response.ok) {
        const error =
          record.error && typeof record.error === "object"
            ? (record.error as Record<string, unknown>)
            : {};
        setFailure({
          code: isErrorCode(error.code) ? error.code : "unknown",
          detail: typeof error.detail === "string" ? error.detail : undefined,
        });
        return;
      }
      setSummary(record.summary as OrgImportSummary);
      setPicked(null);
    } catch {
      setFailure({ code: "unknown" });
    } finally {
      setBusy(false);
    }
  };

  // The page is refreshed when the dialog closes, not when the load ends: the
  // first load swaps the empty state for the chart, which would unmount this
  // dialog and take the result away before it is read.
  const close = () => {
    setOpen(false);
    if (summary) router.refresh();
  };

  const warnings = summary
    ? ORG_SNAPSHOT_WARNINGS.filter((code) => (summary.warnings[code] ?? 0) > 0)
    : [];

  return (
    <>
      <Button
        variant={variant}
        onClick={() => {
          reset();
          setOpen(true);
        }}
      >
        <Upload className="size-4" aria-hidden />
        {t("open")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (busy) return;
          if (next) setOpen(true);
          else close();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>

          {summary ? (
            <div className="space-y-3">
              <Callout tone="success" title={t("done")}>
                <p>{t("summaryPeople", summary.people)}</p>
                <p>{t("summaryUnits", summary.units)}</p>
                {(summary.membersLinked ?? 0) > 0 ? (
                  <p>{t("membersLinked", { count: summary.membersLinked ?? 0 })}</p>
                ) : null}
              </Callout>
              {warnings.length > 0 ? (
                <Callout tone="warning" title={t("warningsTitle")}>
                  <ul className="list-disc space-y-1 pl-4">
                    {warnings.map((code: OrgSnapshotWarning) => (
                      <li key={code}>
                        {t(`warnings.${code}`, { count: summary.warnings[code] ?? 0 })}
                      </li>
                    ))}
                  </ul>
                </Callout>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              <input
                ref={input}
                type="file"
                accept="application/json,.json"
                hidden
                tabIndex={-1}
                onChange={(event) => void pick(event.target.files?.[0])}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  {t("choose")}
                </Button>
                <span className="min-w-0 truncate text-small text-soft-ink">
                  {picked ? picked.name : t("fileHint")}
                </span>
              </div>
              {picked ? (
                <p className="text-small text-near-ink" role="status">
                  {t("preview", { units: picked.units, people: picked.people })}
                </p>
              ) : null}
              {failure ? (
                <Callout tone="danger">
                  <p>{t(`errors.${failure.code}`)}</p>
                  {failure.detail ? (
                    <p className="mt-1 break-words font-mono text-caption">{failure.detail}</p>
                  ) : null}
                </Callout>
              ) : null}
            </div>
          )}

          <DialogFooter>
            {summary ? (
              <Button onClick={close}>{t("close")}</Button>
            ) : (
              <>
                <Button variant="outline" disabled={busy} onClick={close}>
                  {t("cancel")}
                </Button>
                <Button disabled={!picked || busy} onClick={() => void submit()}>
                  {busy ? t("importing") : t("submit")}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
