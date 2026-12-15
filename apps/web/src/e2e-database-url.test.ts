import { describe, expect, it } from "vitest";

import {
  DEFAULT_E2E_DATABASE_URL,
  resolveE2EDatabaseUrl,
} from "../e2e/constants";

describe("E2E database URL", () => {
  it("preserves the tryjobs_e2e default when no override is configured", () => {
    expect(resolveE2EDatabaseUrl({})).toBe(
      "postgresql://tryjobs:tryjobs@localhost:5432/tryjobs_e2e",
    );
    expect(DEFAULT_E2E_DATABASE_URL).toBe(
      "postgresql://tryjobs:tryjobs@localhost:5432/tryjobs_e2e",
    );
  });

  it("uses the optional TRYJOBS_E2E_DATABASE_URL override", () => {
    expect(
      resolveE2EDatabaseUrl({
        TRYJOBS_E2E_DATABASE_URL:
          "postgresql://tryjobs:tryjobs@localhost:5432/tryjobs_e2e_release_020",
      }),
    ).toBe(
      "postgresql://tryjobs:tryjobs@localhost:5432/tryjobs_e2e_release_020",
    );
  });

  it("treats an empty override as unset", () => {
    expect(resolveE2EDatabaseUrl({ TRYJOBS_E2E_DATABASE_URL: "" })).toBe(
      DEFAULT_E2E_DATABASE_URL,
    );
  });
});
