import { describe, expect, it } from "vitest";

import { deriveUpdaterToken, isValidUpdaterToken } from "./updater-token";

describe("updater token", () => {
  // The CLI test (tooling/tryjobs/test/updater.test.mjs) asserts this same value.
  it("is a stable HMAC of the cron secret", () => {
    expect(deriveUpdaterToken("cron-secret")).toBe(
      "910f0979294e537aa44070a8a034b0c16e9c32460b605c0496e5682502dfc3c6",
    );
  });

  it("accepts only the derived token", () => {
    const token = deriveUpdaterToken("cron-secret");
    expect(isValidUpdaterToken(token, "cron-secret")).toBe(true);
    expect(isValidUpdaterToken("cron-secret", "cron-secret")).toBe(false);
    expect(isValidUpdaterToken(token, "other-secret")).toBe(false);
    expect(isValidUpdaterToken(null, "cron-secret")).toBe(false);
    expect(isValidUpdaterToken(token, undefined)).toBe(false);
  });
});
