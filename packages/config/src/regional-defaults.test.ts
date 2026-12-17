import { describe, expect, it } from "vitest";

import { defaultCurrency, defaultTimeZone } from "./regional-defaults";

describe("regional defaults", () => {
  it("are values the runtime knows", () => {
    expect(Intl.supportedValuesOf("currency")).toContain(defaultCurrency);
    expect(new Intl.DateTimeFormat("en-US", { timeZone: defaultTimeZone }).resolvedOptions().timeZone).toBe(defaultTimeZone);
  });
});
