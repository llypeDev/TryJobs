import "server-only";

import { defaultLocale } from "@/i18n/config";
import { translatorFor } from "@/i18n/translator";
import { interviewModeTitle, interviewTypeTitle } from "@/features/interviews/shared";
import { webhookEventLabelKey, type WebhookEvent } from "@/server/webhooks/events";

/**
 * Text for the messages TryJobs posts to a team channel (Slack, Discord,
 * Telegram, Outlook). A channel has many readers and no language of its own, so
 * these use the product's default language.
 */
export function chatText(key: string, values?: Record<string, string>): string {
  return translatorFor(defaultLocale, "labels.chatMessages")(key, values);
}

/** "Candidate hired", for the heading of a message. */
export function eventTitle(event: WebhookEvent): string {
  return translatorFor(defaultLocale, "labels.webhooks.events")(webhookEventLabelKey(event));
}

const APPLICATION_STATUSES = new Set(["active", "hired", "rejected", "withdrawn"]);

export function applicationStatusText(status: string): string {
  return APPLICATION_STATUSES.has(status) ? translatorFor(defaultLocale, "ui.statusBadge")(status) : status;
}

/** "Entrevista técnica · Chamada de vídeo". */
export function interviewFormatText(type: unknown, mode: unknown): string {
  const t = translatorFor(defaultLocale, "labels.interviews");
  return [
    typeof type === "string" && type ? interviewTypeTitle(t, type) : null,
    typeof mode === "string" && mode ? interviewModeTitle(t, mode) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** An event's date and time as the workspace reads them, or the text itself when it is not a date. */
export function chatDateTime(value: unknown, timeZone: string): string {
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(defaultLocale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
}
