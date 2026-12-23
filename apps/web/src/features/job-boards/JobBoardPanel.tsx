"use client";

import Link from "next/link";
import type { Route } from "next";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowUpRightIcon, CopyIcon, LinkIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SecretInput } from "@/components/ui/secret-input";
import type { StatusPillTone } from "@/components/ui/status-pill";
import { Switch } from "@/components/ui/switch";
import type { JobFeedExclusion } from "@/features/job-feeds/build";
import { MIN_DESCRIPTION_LENGTH } from "@/features/job-feeds/limits";
import { IntegrationHeader } from "@/features/workspaces/IntegrationDetailShell";
import { toast } from "@/lib/notification-island/toast";
import { copyText } from "@/lib/utils";

import { saveJobBoardApplyAction, saveJobBoardSettingsAction } from "./actions";
import {
  getJobBoard,
  jobBoardStatus,
  type JobBoardApplyKind,
  type JobBoardField,
  type JobBoardId,
  type JobBoardStatus,
} from "./catalog";
import type { JobBoardPanelData } from "./data";
import { IncompleteLocations } from "./IncompleteLocations";
import { jobBoardLogo } from "./JobBoardLogo";
import type { ReceivedApplications } from "./received";
import { ReceivedApplicationsCard } from "./ReceivedApplicationsCard";

const STATUS_TONE: Record<JobBoardStatus, StatusPillTone> = {
  off: "neutral",
  waiting: "warning",
  reading: "success",
  manual: "info",
  automatic: "success",
};

const EXCLUSION_KEY: Record<JobFeedExclusion, string> = {
  optedOut: "reasonOptedOut",
  descriptionTooShort: "reasonDescriptionTooShort",
  missingLocation: "reasonMissingLocation",
};

/** Steps shown for each way a site takes jobs, in order. */
const STEPS = { feed: 4, manual: 3, automatic: 2 } as const;

export function JobBoardPanel({
  boardId,
  data,
  received,
  canEdit,
}: {
  boardId: JobBoardId;
  data: JobBoardPanelData;
  /** Null when this person may not see candidates. */
  received: ReceivedApplications | null;
  canEdit: boolean;
}) {
  const board = getJobBoard(boardId)!;
  const t = useTranslations("features.jobBoards");
  const format = useFormatter();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState<Record<JobBoardField, string>>({
    contactEmail: data.settings.contactEmail ?? "",
    companyId: data.settings.companyId ?? "",
    accountUrl: data.settings.accountUrl ?? "",
  });
  const [missing, setMissing] = useState<JobBoardField | null>(null);
  const { name } = board;
  const status = jobBoardStatus(board, data.settings);
  const enabled = data.settings.enabled;
  const actionUrl = data.settings.accountUrl ?? board.actionUrl;

  function save(nextEnabled: boolean) {
    // Say what is missing on the field itself; the server checks it again.
    const empty = nextEnabled ? (board.required.find((field) => !values[field].trim()) ?? null) : null;
    setMissing(empty);
    if (empty) {
      document.getElementById(`job-board-${empty}`)?.focus();
      return;
    }
    startTransition(async () => {
      const result = await saveJobBoardSettingsAction({ board: board.id, enabled: nextEnabled, ...values });
      if (!result.ok) {
        toast.error(result.error ?? t("saveFailed"));
        return;
      }
      toast.success(nextEnabled === enabled ? t("saved") : nextEnabled ? t("turnedOn", { name }) : t("turnedOff", { name }));
      router.refresh();
    });
  }

  async function copy(value: string, message: string) {
    await copyText(value);
    toast.success(message);
  }

  return (
    <div className="space-y-6">
      <IntegrationHeader
        logo={jobBoardLogo(board.id)}
        logoClassName="size-9"
        name={name}
        description={t(`modes.${board.mode}`)}
        statusLabel={t(`status.${status}`)}
        statusTone={STATUS_TONE[status]}
        action={
          canEdit && board.mode !== "automatic" ? (
            <label className="flex h-9 items-center gap-2 rounded-[var(--radius-btn)] border border-mist-border bg-pure-snow px-3 text-sm">
              <Switch
                checked={enabled}
                disabled={pending}
                onCheckedChange={(next) => save(next)}
                aria-label={t("enableSwitchLabel", { name })}
              />
              <span className="text-muted-foreground">{enabled ? t("on") : t("off")}</span>
            </label>
          ) : null
        }
      />

      {received && (status !== "off" || received.integration + received.other > 0) ? (
        <ReceivedApplicationsCard received={received} source={board.id} />
      ) : null}

      <Card className="gap-4 p-6">
        <div className="space-y-1">
          <h2 className="text-title font-semibold text-near-ink">{t("howTitle")}</h2>
          <p className="text-sm text-soft-ink">{t(`notes.${board.note}`)}</p>
        </div>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-near-ink marker:text-soft-ink">
          {Array.from({ length: STEPS[board.mode] }, (_, index) => (
            <li key={index}>{t(`steps.${board.mode}.${index + 1}`, { name })}</li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={actionUrl} target="_blank" rel="noreferrer">
              {board.id === "linkedin" ? t("action.linkedin") : t(`action.${board.mode}`, { name })}
              <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
            </a>
          </Button>
          {board.docsUrl && board.docsUrl !== board.actionUrl ? (
            <Button asChild variant="ghost" size="sm">
              <a href={board.docsUrl} target="_blank" rel="noreferrer">
                {t("docs")}
                <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
              </a>
            </Button>
          ) : null}
        </div>
      </Card>

      {canEdit && board.fields.length > 0 ? (
        <Card className="p-6">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              save(enabled);
            }}
          >
            <h2 className="mb-4 text-title font-semibold text-near-ink">{t("settingsTitle")}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {board.fields.map((field) => (
                <div key={field} className="space-y-1.5">
                  <Label htmlFor={`job-board-${field}`}>
                    {t(`fields.${field}.label`, { name })}
                    {board.required.includes(field) ? <span className="font-normal text-soft-ink"> {t("required")}</span> : null}
                  </Label>
                  <Input
                    id={`job-board-${field}`}
                    type={field === "contactEmail" ? "email" : field === "accountUrl" ? "url" : "text"}
                    inputMode={field === "companyId" ? "numeric" : undefined}
                    value={values[field]}
                    onChange={(event) => {
                      setValues((current) => ({ ...current, [field]: event.target.value }));
                      setMissing((current) => (current === field ? null : current));
                    }}
                    placeholder={field === "contactEmail" ? "vagas@suaempresa.com.br" : field === "companyId" ? "1234567" : "https://"}
                    autoComplete="off"
                    aria-invalid={missing === field}
                    aria-describedby={`job-board-${field}-hint`}
                  />
                  {missing === field ? (
                    <p role="alert" className="text-xs text-destructive">
                      {t("fieldRequired")}
                    </p>
                  ) : null}
                  <p id={`job-board-${field}-hint`} className="text-xs text-soft-ink">
                    {field === "contactEmail" && board.id === "indeed"
                      ? t("fields.contactEmail.hintIndeed")
                      : t(`fields.${field}.hint`, { name })}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-5 flex justify-end">
              <Button type="submit" disabled={pending}>
                {t("save")}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {data.feedUrl ? (
        <Card className="gap-3 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-title font-semibold text-near-ink">{t("feedTitle")}</h2>
            <span className="text-sm text-soft-ink">
              {t("jobsIncluded", { included: data.included, total: data.openJobs })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-hairline bg-card-inset px-3 py-2 font-mono text-xs">
              {data.feedUrl}
            </code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void copy(data.feedUrl!, t("feedCopied"))}
              aria-label={t("copyFeed", { name })}
            >
              <CopyIcon className="size-4" />
              {t("copy")}
            </Button>
          </div>
          <p className="text-sm text-soft-ink">
            {!enabled
              ? t("feedOff")
              : data.settings.lastReadAt
                ? t("lastRead", {
                    reader: data.settings.lastReadBy ?? name,
                    date: format.dateTime(data.settings.lastReadAt, { dateStyle: "medium", timeStyle: "short" }),
                  })
                : t("neverRead")}
          </p>
          {data.excluded.length > 0 ? (
            <div>
              <p className="text-xs font-medium text-soft-ink">{t("leftOut", { count: data.excluded.length })}</p>
              <ul className="mt-1 space-y-0.5 text-xs text-soft-ink">
                {data.excluded.map((job) => (
                  <li key={job.id}>
                    <Link
                      href={`/dashboard/jobs/${job.id}/edit` as Route}
                      className="font-medium text-near-ink underline-offset-2 hover:underline"
                    >
                      {job.title}
                    </Link>{" "}
                    · {t(EXCLUSION_KEY[job.reason], { min: (board.format && MIN_DESCRIPTION_LENGTH[board.format]) ?? 0 })}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <IncompleteLocations name={name} jobs={data.incomplete} />
        </Card>
      ) : null}

      {board.apply && data.apply ? (
        <JobBoardApplyCard
          boardId={board.id}
          kind={board.apply}
          name={name}
          feedOn={enabled}
          settings={data.settings}
          apply={data.apply}
          openJobs={data.openJobs}
          canEdit={canEdit}
        />
      ) : null}

      {board.mode === "manual" ? (
        <Card className="gap-0 p-0">
          <div className="space-y-1 px-6 py-5">
            <h2 className="text-title font-semibold text-near-ink">{t("postsTitle")}</h2>
            <p className="text-sm text-soft-ink">{t("postsHint")}</p>
          </div>
          {data.posts.length === 0 ? (
            <p className="border-t border-hairline px-6 py-5 text-sm text-soft-ink">{t("noOpenJobs")}</p>
          ) : (
            <ul className="divide-y divide-hairline border-t border-hairline">
              {data.posts.map((post) => (
                <li key={post.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-near-ink">{post.title}</p>
                    {post.location ? <p className="truncate text-xs text-soft-ink">{post.location}</p> : null}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void copy(post.text, t("textCopied"))}
                      aria-label={t("copyTextOf", { title: post.title })}
                    >
                      <CopyIcon className="size-4" />
                      {t("copyText")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void copy(post.url, t("linkCopied"))}
                      aria-label={t("copyLinkOf", { title: post.title })}
                    >
                      <LinkIcon className="size-4" />
                      {t("copyLink")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {board.mode === "automatic" ? (
        <Card className="gap-3 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-title font-semibold text-near-ink">{t("sitemapTitle")}</h2>
            <span className="text-sm text-soft-ink">{t("openJobs", { count: data.openJobs })}</span>
          </div>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-hairline bg-card-inset px-3 py-2 font-mono text-xs">
              {data.sitemapUrl}
            </code>
            <Button type="button" variant="outline" size="sm" onClick={() => void copy(data.sitemapUrl, t("sitemapCopied"))}>
              <CopyIcon className="size-4" />
              {t("copy")}
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

/** "Apply on the site": Indeed Apply (token and secret) or Talent Apply. */
function JobBoardApplyCard({
  boardId,
  kind,
  name,
  feedOn,
  settings,
  apply,
  openJobs,
  canEdit,
}: {
  boardId: JobBoardId;
  kind: JobBoardApplyKind;
  name: string;
  feedOn: boolean;
  settings: JobBoardPanelData["settings"];
  apply: NonNullable<JobBoardPanelData["apply"]>;
  openJobs: number;
  canEdit: boolean;
}) {
  const t = useTranslations("features.jobBoards.apply");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [clientId, setClientId] = useState(settings.applyClientId ?? "");
  const [secret, setSecret] = useState("");
  const [incomplete, setIncomplete] = useState(false);
  const on = settings.applyEnabled;
  const usesCredentials = kind === "indeed";

  function save(nextOn: boolean) {
    const missing = nextOn && usesCredentials && (!clientId.trim() || !(secret.trim() || settings.applyHasSecret));
    setIncomplete(missing);
    if (missing) {
      document.getElementById(clientId.trim() ? "job-board-apply-secret" : "job-board-apply-client-id")?.focus();
      return;
    }
    startTransition(async () => {
      const result = await saveJobBoardApplyAction({ board: boardId, enabled: nextOn, clientId, secret });
      if (!result.ok) {
        toast.error(result.error ?? t("saveFailed"));
        return;
      }
      setSecret("");
      toast.success(nextOn === on ? t("saved") : nextOn ? t("turnedOn", { name }) : t("turnedOff", { name }));
      router.refresh();
    });
  }

  return (
    <Card className="gap-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-title font-semibold text-near-ink">{t(`title.${kind}`)}</h2>
          <p className="text-sm text-soft-ink">{t(`description.${kind}`)}</p>
        </div>
        {canEdit ? (
          <label className="flex h-9 items-center gap-2 rounded-[var(--radius-btn)] border border-mist-border bg-pure-snow px-3 text-sm">
            <Switch
              checked={on}
              disabled={pending}
              onCheckedChange={(next) => save(next)}
              aria-label={t("switchLabel", { name })}
            />
            <span className="text-muted-foreground">{on ? t("on") : t("off")}</span>
          </label>
        ) : null}
      </div>

      {canEdit && usesCredentials ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save(on);
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="job-board-apply-client-id">{t("clientId.label")}</Label>
              <Input
                id="job-board-apply-client-id"
                value={clientId}
                onChange={(event) => {
                  setClientId(event.target.value);
                  setIncomplete(false);
                }}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={incomplete && !clientId.trim()}
                aria-describedby="job-board-apply-client-id-hint"
              />
              <p id="job-board-apply-client-id-hint" className="text-xs text-soft-ink">
                {t("clientId.hint")}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="job-board-apply-secret">{t("secret.label")}</Label>
              <SecretInput
                id="job-board-apply-secret"
                value={secret}
                onChange={(event) => {
                  setSecret(event.target.value);
                  setIncomplete(false);
                }}
                placeholder={settings.applyHasSecret ? "••••••••••••" : undefined}
                aria-invalid={incomplete && Boolean(clientId.trim())}
                aria-describedby="job-board-apply-secret-hint"
              />
              <p id="job-board-apply-secret-hint" className="text-xs text-soft-ink">
                {settings.applyHasSecret ? t("secret.stored") : t("secret.hint")}
              </p>
            </div>
          </div>
          {incomplete ? (
            <p role="alert" className="mt-3 text-xs text-destructive">
              {t("credentialsRequired")}
            </p>
          ) : null}
          <div className="mt-5 flex justify-end">
            <Button type="submit" disabled={pending}>
              {t("save")}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="space-y-2 border-t border-hairline pt-4 text-sm text-soft-ink">
        {on && !feedOn ? <p className="font-medium text-near-ink">{t("needsFeed", { name })}</p> : null}
        <p>{t("eligible", { eligible: apply.eligible, total: openJobs, name })}</p>
        <p>{t(`limits.${kind}`, { name })}</p>
        <p>{t("privacy", { name })}</p>
        <p className="break-all">
          {t("postUrl", { name })} <code className="font-mono text-xs text-near-ink">{apply.postUrl}</code>
        </p>
      </div>
    </Card>
  );
}
