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

import type { LoadAccessReview } from "./access-shared";
import { LoadAccessChoice, changesAccess } from "./LoadAccessChoice";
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

type Picked = {
  name: string;
  text: string;
  units: number;
  people: number;
  review: LoadAccessReview;
};
type Failure = { code: ErrorCode; detail?: string };

const isErrorCode = (value: unknown): value is (typeof ERROR_CODES)[number] =>
  (ERROR_CODES as readonly unknown[]).includes(value);

const lengthOf = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

const recordOf = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** Sends the file, and answers what came back or why it was refused. */
async function send(
  text: string,
  query = "",
): Promise<{ body: Record<string, unknown> } | { failure: Failure }> {
  try {
    const response = await fetch(`/api/org-chart/import${query}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: text,
    });
    const body = recordOf(await response.json().catch(() => null));
    if (response.ok) return { body };
    const { code, detail } = recordOf(body.error);
    return {
      failure: {
        code: isErrorCode(code) ? code : "unknown",
        detail: typeof detail === "string" ? detail : undefined,
      },
    };
  } catch {
    return { failure: { code: "unknown" } };
  }
}

/** Opens the import dialog: pick the JSON file, see what it holds and whose access it changes, load it. */
export function OrgChartImportButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  const t = useTranslations("pages.dashboardOrgChart.importDialog");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [summary, setSummary] = useState<OrgImportSummary | null>(null);
  const [changeAccess, setChangeAccess] = useState(true);
  const [working, setWorking] = useState<"checking" | "importing" | null>(null);
  const busy = working !== null;

  const reset = () => {
    setPicked(null);
    setFailure(null);
    setSummary(null);
    setWorking(null);
  };

  const pick = async (file: File | undefined) => {
    setFailure(null);
    setSummary(null);
    setPicked(null);
    if (!file) return;
    setWorking("checking");
    let text: string;
    let record: Record<string, unknown>;
    try {
      text = await file.text();
      record = recordOf(JSON.parse(text));
    } catch {
      setFailure({ code: "invalid_json" });
      setWorking(null);
      return;
    }
    const answer = await send(text, "?check=1");
    if ("failure" in answer) {
      setFailure(answer.failure);
    } else {
      const review = answer.body.review as LoadAccessReview;
      setPicked({
        name: file.name,
        text,
        units: lengthOf(record.units),
        people: lengthOf(record.people),
        review,
      });
      // A file that may be missing part of the company suspends nobody by default.
      setChangeAccess(!review.incomplete);
    }
    setWorking(null);
  };

  const submit = async () => {
    if (!picked) return;
    setWorking("importing");
    setFailure(null);
    const answer = await send(
      picked.text,
      changeAccess && changesAccess(picked.review) ? "?access=1" : "",
    );
    if ("failure" in answer) {
      setFailure(answer.failure);
    } else {
      setSummary(answer.body.summary as OrgImportSummary);
      setPicked(null);
    }
    setWorking(null);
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
                {summary.access ? <p>{t("summaryAccess", summary.access)}</p> : null}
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
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  // So that the same file can be chosen again once it is corrected.
                  event.target.value = "";
                  void pick(file);
                }}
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
                  {picked ? picked.name : working ? t("checking") : t("fileHint")}
                </span>
              </div>
              {picked ? (
                <>
                  <p className="text-small text-near-ink" role="status">
                    {t("preview", { units: picked.units, people: picked.people })}
                  </p>
                  <LoadAccessChoice
                    review={picked.review}
                    checked={changeAccess}
                    onChange={setChangeAccess}
                    disabled={busy}
                  />
                </>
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

          {/* In view however long the list of accounts is. */}
          <DialogFooter className="sticky -bottom-6 -mx-6 -mb-6 border-t border-hairline bg-pure-snow px-6 py-4">
            {summary ? (
              <Button onClick={close}>{t("close")}</Button>
            ) : (
              <>
                <Button variant="outline" disabled={busy} onClick={close}>
                  {t("cancel")}
                </Button>
                <Button disabled={!picked || busy} onClick={() => void submit()}>
                  {working === "importing" ? t("importing") : t("submit")}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
