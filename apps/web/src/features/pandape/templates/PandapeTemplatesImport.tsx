"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { hasPandapeCredentials, PandapeCredentials } from "../PandapeCredentials";
import {
  importPandapeTemplatesAction,
  listPandapeRolesAction,
  readPandapeRolesAction,
  type PandapeRoleView,
} from "./actions";
import type { PandapeTemplateDraft } from "./draft";
import { ResultStep } from "./ResultStep";
import { RolesStep } from "./RolesStep";
import type { PandapeTemplateOutcome } from "./service";
import { isRoleSuggested, MAX_ROLES_PER_READ, MAX_TEMPLATES_PER_IMPORT } from "./shared";
import { folderChoices, templateStages, type FolderChoice } from "./stages";
import { StagesStep } from "./StagesStep";

type Step = "connect" | "select" | "read" | "stages" | "create" | "done";

/** Pandapé's limit opens again within five minutes; ask at this pace until it does. */
const RETRY_MS = 20_000;
const MAX_RETRIES = 18;

function chunks<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

/**
 * Pandapé migration, template side: list the roles behind the account's
 * vacancy models and past processes, read the chosen ones, confirm what each
 * stage means and create the templates. The client id and secret live in this
 * component's memory only.
 */
export function PandapeTemplatesImport({ departments }: { departments: string[] }) {
  const t = useTranslations("features.pandape.templates");
  const tImport = useTranslations("features.pandape.import");
  const [step, setStep] = useState<Step>("connect");
  const [credentials, setCredentials] = useState({ clientId: "", clientSecret: "" });
  const [listing, setListing] = useState(false);
  const [roles, setRoles] = useState<PandapeRoleView[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [progress, setProgress] = useState({ done: 0, total: 0, waiting: false });
  const [drafts, setDrafts] = useState<PandapeTemplateDraft[]>([]);
  const [unreadable, setUnreadable] = useState<string[]>([]);
  const [choices, setChoices] = useState<FolderChoice[]>([]);
  const [outcomes, setOutcomes] = useState<PandapeTemplateOutcome[]>([]);
  /** Raised to stop the running loop: by the cancel button, or by leaving the page. */
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  async function list() {
    setListing(true);
    const result = await listPandapeRolesAction(credentials);
    setListing(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setRoles(result.roles);
    setSelected(new Set(result.roles.filter((role) => isRoleSuggested(role)).map((role) => role.key)));
    setStep("select");
  }

  /** Repeats a read while Pandapé asks to slow down. Null once the run was stopped. */
  async function patiently<T extends { ok: boolean; retry?: true }>(id: number, call: () => Promise<T>) {
    for (let attempt = 0; ; attempt += 1) {
      const result = await call();
      if (run.current !== id) return null;
      if (result.ok || !result.retry || attempt >= MAX_RETRIES) return result;
      setProgress((current) => ({ ...current, waiting: true }));
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      if (run.current !== id) return null;
      setProgress((current) => ({ ...current, waiting: false }));
    }
  }

  async function read() {
    const id = (run.current += 1);
    const wanted = roles.filter((role) => selected.has(role.key));
    const found: PandapeTemplateDraft[] = [];
    const missing: string[] = [];
    setProgress({ done: 0, total: wanted.length, waiting: false });
    setStep("read");
    for (const part of chunks(wanted, MAX_ROLES_PER_READ)) {
      const result = await patiently(id, () =>
        readPandapeRolesAction({
          ...credentials,
          roles: part.map(({ key, source, label, code, ids }) => ({ key, source, label, code, ids })),
        }),
      );
      if (!result) return;
      if (!result.ok) {
        toast.error(result.error);
        setStep("select");
        return;
      }
      for (const [index, reading] of result.readings.entries()) {
        if (reading.draft) found.push(reading.draft);
        else missing.push(part[index]!.label);
      }
      setProgress((current) => ({ ...current, done: current.done + part.length }));
    }
    if (found.length === 0) {
      toast.error(t("nothingRead"));
      setStep("select");
      return;
    }
    setDrafts(found);
    setUnreadable(missing);
    setChoices(folderChoices(found.map((draft) => draft.folders)));
    setStep("stages");
  }

  async function create(department: string | null) {
    const id = (run.current += 1);
    const byFolder = new Map(choices.map((choice) => [choice.key, choice]));
    const ready = drafts.map((draft) => ({ ...draft, stages: templateStages(draft.folders, byFolder) }));
    const done: PandapeTemplateOutcome[] = [];
    setProgress({ done: 0, total: ready.length, waiting: false });
    setStep("create");
    for (const part of chunks(ready, MAX_TEMPLATES_PER_IMPORT)) {
      const result = await importPandapeTemplatesAction({ drafts: part, department });
      if (run.current !== id) return;
      if (!result.ok) {
        toast.error(result.error);
        if (done.length === 0) {
          setStep("stages");
          return;
        }
        // Keep what was created on screen; the rest can be imported again.
        done.push(...part.map((draft) => ({ key: draft.key, outcome: "failed" as const, name: draft.name })));
      } else {
        done.push(...result.outcomes);
      }
      setProgress((current) => ({ ...current, done: current.done + part.length }));
    }
    setOutcomes(done);
    // The credentials are not needed any more; drop them from memory.
    setCredentials({ clientId: "", clientSecret: "" });
    setStep("done");
  }

  function stop() {
    run.current += 1;
    setStep("select");
  }

  if (step === "connect") {
    return (
      <Card className="gap-4 p-5">
        <div>
          <h2 className="text-base font-semibold text-near-ink">{tImport("connectTitle")}</h2>
          <p className="text-sm text-soft-ink">{tImport("connectHelp")}</p>
        </div>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void list();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <PandapeCredentials value={credentials} onChange={setCredentials} />
          </div>
          <p className="text-xs text-soft-ink">{tImport("credentialsNote")}</p>
          <Button type="submit" disabled={listing || !hasPandapeCredentials(credentials)}>
            {listing ? tImport("loading") : t("list")}
          </Button>
        </form>
      </Card>
    );
  }

  if (step === "select") {
    return (
      <RolesStep
        roles={roles}
        selected={selected}
        onSelect={setSelected}
        onBack={() => setStep("connect")}
        onContinue={() => void read()}
      />
    );
  }

  if (step === "stages") {
    return (
      <StagesStep
        templates={drafts.length}
        choices={choices}
        onChoice={(key, change) =>
          setChoices((current) => current.map((choice) => (choice.key === key ? { ...choice, ...change } : choice)))
        }
        unreadable={unreadable}
        departments={departments}
        onBack={() => setStep("select")}
        onCreate={(department) => void create(department)}
      />
    );
  }

  if (step === "done") {
    return (
      <ResultStep
        outcomes={outcomes}
        leftOut={
          new Map(
            drafts
              .filter((draft) => draft.leftOutQuestions.length > 0)
              .map((draft) => [draft.key, draft.leftOutQuestions]),
          )
        }
        onAgain={() => setStep("connect")}
      />
    );
  }

  const percent = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  const title = t(step === "read" ? "readingTitle" : "creatingTitle");
  return (
    <Card className="gap-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-near-ink">{title}</h2>
        <span className="text-sm text-soft-ink tabular-nums">
          {t("progress", { done: progress.done, total: progress.total })}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={title}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-sm text-soft-ink" aria-live="polite">
        {progress.waiting ? t("waiting") : t("keepOpen")}
      </p>
      {step === "read" ? (
        <div>
          <Button variant="outline" onClick={stop}>
            {t("cancel")}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
