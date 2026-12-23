import { describe, expect, it } from "vitest";

import { translatorFor } from "@/i18n/translator";

import { localizeNotification, withNotificationCopy } from "./copy";

function reader(locale: string) {
  const t = translatorFor(locale, "labels.notifications");
  return t as unknown as Parameters<typeof localizeNotification>[1];
}

describe("localizeNotification", () => {
  it("writes stored calendar days the way the reader does", () => {
    const row = {
      title: "Offer sent",
      body: "Expires 2026-12-31",
      metadata: withNotificationCopy(undefined, {
        key: "example",
        values: { day: "2026-12-31", name: "2026-12-31 plan", count: 3 },
      }),
    };
    const seen: Record<string, unknown>[] = [];
    const t = Object.assign(
      (_key: string, values?: Record<string, string | number>) => {
        seen.push(values ?? {});
        return "";
      },
      { has: () => true },
    );
    localizeNotification(row, t, "pt-BR");
    expect(seen[0]).toEqual({ day: "31 de dez. de 2026", name: "2026-12-31 plan", count: 3 });
  });

  it("keeps the stored text when the row has no copy", () => {
    const row = { title: "Stored title", body: null, metadata: { applicationId: "a" } };
    expect(localizeNotification(row, reader("pt-BR"), "pt-BR")).toEqual({
      title: "Stored title",
      body: null,
    });
  });
});
