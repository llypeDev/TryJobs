import { describe, expect, it } from "vitest";

import { translatorFor } from "@/i18n/translator";

import { buildNativeNotice, formatNoticeDate } from "./notice-content";

const t = translatorFor("en", "labels.esign.notices");

describe("buildNativeNotice", () => {
  it("says earlier signatures are kept but do not carry over when voided", () => {
    const notice = buildNativeNotice({ event: "voided", audience: "signer", recipientEmail: "a@b.test", documentName: "Offer.pdf", actorName: "Sam", signedBefore: [{ name: "Ana", signedAt: null }] }, "Acme", t);
    expect(notice.paragraphs.join(" ")).toContain("Ana");
    expect(notice.paragraphs.join(" ")).toContain("kept in the audit record");
    expect(notice.paragraphs.join(" ")).toContain("sign again");
  });
  it("includes the decline reason for the sender", () => {
    const notice = buildNativeNotice({ event: "declined", audience: "sender", recipientEmail: "s@b.test", documentName: "Offer.pdf", actorName: "Ana", reason: "Salary" }, "Acme", t);
    expect(notice.subject).toContain("Ana declined");
    expect(notice.paragraphs.join(" ")).toContain("Salary");
  });
  it("counts remaining signers in the receipt", () => {
    const notice = buildNativeNotice({ event: "receipt", audience: "signer", recipientEmail: "a@b.test", documentName: "X.pdf", signerCount: 3, signedCount: 1 }, "Acme", t);
    expect(notice.paragraphs[0]).toContain("2 more people");
  });
  it("formats dates readably in UTC", () => {
    expect(formatNoticeDate("2026-11-14T15:30:00.000Z", "en")).toBe("November 14, 2026 at 3:30 PM UTC");
    expect(formatNoticeDate("2026-11-14T15:30:00.000Z", "pt-BR")).toBe("14 de novembro de 2026 às 15:30 UTC");
  });
  it("writes every event in Portuguese, with no English or raw key left", () => {
    const pt = translatorFor("pt-BR", "labels.esign.notices");
    const base = { recipientEmail: "a@b.test", documentName: "Contrato.pdf", actorName: "Ana", reason: "Prazo", signerCount: 3, signedCount: 1, hasToken: true, documentUrl: "/d", signedBefore: [{ name: "Bia", signedAt: null }] };
    for (const event of ["completed", "receipt", "voided", "expired", "declined"] as const) {
      for (const audience of ["signer", "sender"] as const) {
        const notice = buildNativeNotice({ ...base, event, audience }, "Acme", pt);
        const text = JSON.stringify(notice);
        expect(text).not.toMatch(/labels\.esign|\b(the|sign|signed|request|your)\b/i);
        expect(notice.subject).toContain("Contrato.pdf");
      }
    }
  });
});
