import { NextResponse, type NextRequest } from "next/server";

import { addSuppression } from "@/lib/email/suppression";
import { verifyUnsubscribeToken } from "@/lib/email/unsubscribe-token";
import { createLogger } from "@/lib/logger";
import { getLocale, getTranslations } from "@/i18n/server";

const log = createLogger("api-email-unsubscribe");

export const runtime = "nodejs";

async function page(title: string, body: string, form?: { token: string; button: string }) {
  const escape = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const html = `<!doctype html><html lang="${await getLocale()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1rem;color:#1b1b1b}button{font:inherit;padding:.6rem 1rem;border:0;border-radius:.4rem;background:#1b1b1b;color:#fff;cursor:pointer}</style></head><body><h1>${escape(title)}</h1><p>${escape(body)}</p>${form ? `<form method="post" action="?token=${escape(form.token)}"><button type="submit">${escape(form.button)}</button></form>` : ""}</body></html>`;
  return new NextResponse(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

/**
 * The page a recipient reaches from an email's unsubscribe link. It only asks
 * for confirmation: mail scanners follow links, and a GET must not unsubscribe
 * anyone. Mail apps that support one-click unsubscribe (RFC 8058) POST instead.
 */
export async function GET(request: NextRequest) {
  const t = await getTranslations("pages.unsubscribe");
  const token = request.nextUrl.searchParams.get("token") ?? "";
  if (!verifyUnsubscribeToken(token)) {
    return page(t("invalidTitle"), t("invalidBody"));
  }
  return page(t("title"), t("body"), { token, button: t("button") });
}

export async function POST(request: NextRequest) {
  const t = await getTranslations("pages.unsubscribe");
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const verified = verifyUnsubscribeToken(token);
  if (!verified) {
    return page(t("invalidTitle"), t("invalidBody"));
  }
  try {
    await addSuppression({
      workspaceId: verified.workspaceId,
      email: verified.email,
      reason: "unsubscribe",
    });
  } catch (error) {
    log.error(error, "unsubscribe could not be saved");
    return new NextResponse(t("unavailable"), { status: 500 });
  }
  return page(t("doneTitle"), t("doneBody"));
}
