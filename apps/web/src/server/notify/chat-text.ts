import "server-only";

import { defaultLocale } from "@/i18n/config";
import { translatorFor } from "@/i18n/translator";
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
