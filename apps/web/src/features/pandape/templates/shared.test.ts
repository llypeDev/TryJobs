import { describe, expect, it } from "vitest";

import { isRoleSuggested, usedWithin } from "./shared";

const now = new Date("2026-12-28T12:00:00.000Z");

describe("what the import proposes", () => {
  it("measures the last use in months", () => {
    expect(usedWithin("2026-01-02T00:00:00.000Z", "months12", now)).toBe(true);
    expect(usedWithin("2025-12-01T00:00:00.000Z", "months12", now)).toBe(false);
    expect(usedWithin("2025-12-01T00:00:00.000Z", "months24", now)).toBe(true);
    expect(usedWithin(null, "months24", now)).toBe(false);
    expect(usedWithin(null, "any", now)).toBe(true);
  });

  it("ticks models still missing and recent processes no one covers", () => {
    const role = { source: "model" as const, lastUsedAt: null, hasModel: false, inLibrary: false, templateId: null };
    const recent = { ...role, source: "process" as const, lastUsedAt: "2026-11-01T00:00:00.000Z" };
    expect(isRoleSuggested(role, now)).toBe(true);
    expect(isRoleSuggested({ ...role, templateId: "t" }, now)).toBe(false);
    expect(isRoleSuggested({ ...role, inLibrary: true }, now)).toBe(false);
    expect(isRoleSuggested(recent, now)).toBe(true);
    expect(isRoleSuggested({ ...recent, hasModel: true }, now)).toBe(false);
    expect(isRoleSuggested({ ...recent, lastUsedAt: "2024-11-01T00:00:00.000Z" }, now)).toBe(false);
  });
});
