/**
 * Pure builder for the signing notice emails (signed copy, voided, expired,
 * declined). Keeping the wording here, away from the outbox, makes it easy to
 * test and keeps every notice honest about what happened to earlier signers.
 */

export type NativeNoticeEvent = "completed" | "receipt" | "voided" | "expired" | "declined" | "reminder_sent";

export type NativeNoticePayload = {
  event: NativeNoticeEvent;
  audience: "signer" | "sender";
  recipientEmail: string;
  recipientName?: string;
  documentName: string;
  /** Who declined / voided / signed, depending on the event. */
  actorName?: string;
  reason?: string | null;
  /** Signers who had signed before the request ended. */
  signedBefore?: Array<{ name: string; signedAt: string | null }>;
  signerCount?: number;
  signedCount?: number;
  /** Storage keys of documents to attach to the email. */
  attachments?: Array<{ key: string; filename: string; contentType: string }>;
  /** Replaces the CTA with a link to the signer page (token is encrypted in the outbox). */
  hasToken?: boolean;
  documentUrl?: string;
};

export type NativeNoticeContent = {
  subject: string;
  heading: string;
  paragraphs: string[];
  rows: Array<{ label: string; value: string }>;
  cta?: { label: string };
  footnote?: string;
};

/** Translator for `labels.esign.notices`, in the language of whoever receives the email. */
export type NoticeTranslator = (key: string, values?: Record<string, string | number>) => string;

export function formatNoticeDate(value: string | Date | null | undefined, locale: string) {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  return `${new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(date)} UTC`;
}

function signedLine(payload: NativeNoticePayload, t: NoticeTranslator) {
  const signed = payload.signedBefore ?? [];
  if (signed.length === 0) return null;
  return t("priorSignatures", { names: signed.map((entry) => entry.name).join(", ") });
}

export function buildNativeNotice(
  payload: NativeNoticePayload,
  companyName: string,
  t: NoticeTranslator,
): NativeNoticeContent {
  const document = payload.documentName;
  const rows = [{ label: t("document"), value: document }];
  const name = payload.actorName ?? t("aSigner");
  switch (payload.event) {
    case "completed": {
      return {
        subject: t("completed.subject", { document }),
        heading: t("completed.heading"),
        paragraphs: [t(payload.audience === "sender" ? "completed.sender" : "completed.signer", { document })],
        rows,
        footnote: t("completed.footnote"),
      };
    }
    case "receipt": {
      const remaining = Math.max(0, (payload.signerCount ?? 0) - (payload.signedCount ?? 0));
      return {
        subject: t("receipt.subject", { document }),
        heading: t("receipt.heading"),
        paragraphs: [
          remaining > 0 ? t("receipt.waiting", { document, count: remaining }) : t("receipt.done", { document }),
          t("receipt.attached"),
        ],
        rows,
        ...(payload.hasToken ? { cta: { label: t("receipt.cta") } } : {}),
      };
    }
    case "voided": {
      const prior = signedLine(payload, t);
      return {
        subject: t("voided.subject", { document }),
        heading: t("voided.heading"),
        paragraphs: [
          payload.actorName
            ? t("voided.bodyBy", { actor: payload.actorName, company: companyName, document })
            : t("voided.body", { company: companyName, document }),
          ...(payload.reason ? [t("voided.reason", { reason: payload.reason })] : []),
          ...(prior ? [prior] : []),
          t("voided.contact"),
        ],
        rows,
      };
    }
    case "expired": {
      const prior = signedLine(payload, t);
      const toSender = payload.audience === "sender";
      return {
        subject: t("expired.subject", { document }),
        heading: t(toSender ? "expired.headingSender" : "expired.headingSigner"),
        paragraphs: [
          toSender ? t("expired.sender", { name, document }) : t("expired.signer", { document, company: companyName }),
          ...(prior && toSender ? [prior] : []),
        ],
        rows,
      };
    }
    case "declined": {
      const prior = signedLine(payload, t);
      return {
        subject: t("declined.subject", { name, document }),
        heading: t("declined.heading"),
        paragraphs: [
          t("declined.body", { name, document }),
          payload.reason ? t("declined.reason", { reason: payload.reason }) : t("declined.noReason"),
          ...(prior ? [prior] : []),
        ],
        rows,
        ...(payload.documentUrl ? { cta: { label: t("declined.cta") } } : {}),
      };
    }
    default:
      return { subject: document, heading: document, paragraphs: [], rows };
  }
}
