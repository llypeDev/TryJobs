import { describe, expect, it } from "vitest";

import { apiKeyStatus, findWidgetKey, type ApiKeyStatus } from "./api-key-status";

const now = new Date("2026-06-01T12:00:00.000Z");
const before = new Date("2026-05-31T12:00:00.000Z");
const after = new Date("2026-06-02T12:00:00.000Z");

describe("apiKeyStatus", () => {
  it("follows the checks the API runs, in the same order", () => {
    const status = (revokedAt: Date | null, expiresAt: Date | null, creatorIsActive = true) =>
      apiKeyStatus({ type: "secret", revokedAt, expiresAt }, creatorIsActive, now);

    expect(status(null, null)).toBe("active");
    expect(status(null, after)).toBe("active");
    expect(status(null, before)).toBe("expired");
    // The API refuses a key from the very moment it expires.
    expect(status(null, now)).toBe("expired");
    expect(status(null, null, false)).toBe("creator_left");
    expect(status(before, before, false)).toBe("revoked");
    expect(status(null, before, false)).toBe("expired");
  });

  it("does not depend on whoever created a public key", () => {
    const status = (revokedAt: Date | null, expiresAt: Date | null) =>
      apiKeyStatus({ type: "publishable", revokedAt, expiresAt }, false, now);

    expect(status(null, null)).toBe("active");
    expect(status(null, before)).toBe("expired");
    expect(status(before, null)).toBe("revoked");
  });
});

describe("findWidgetKey", () => {
  const key = (id: string, status: ApiKeyStatus, scopes = ["jobs:read"], type = "publishable") => ({
    id,
    type,
    status,
    scopes,
  });

  it("suggests only a public key the widget can list jobs with", () => {
    const working = key("working", "active");
    expect(
      findWidgetKey([
        key("secret", "active", ["jobs:read"], "secret"),
        key("expired", "expired"),
        key("revoked", "revoked"),
        key("apply-only", "active", ["applications:write"]),
        working,
      ]),
    ).toBe(working);
  });

  it("suggests nothing when no key works", () => {
    expect(findWidgetKey([key("expired", "expired")])).toBeUndefined();
    expect(findWidgetKey([])).toBeUndefined();
  });
});
