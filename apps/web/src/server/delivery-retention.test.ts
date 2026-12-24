import { describe, expect, it } from "vitest";

import { deliveryRetentionDays } from "./delivery-retention";

describe("deliveryRetentionDays", () => {
  it("keeps 90 days when the setting is missing, empty or not a number", () => {
    for (const value of [undefined, "", "  ", "ninety"]) {
      expect(deliveryRetentionDays(value)).toBe(90);
    }
  });

  it("stays between 30 and 730 whole days", () => {
    expect(deliveryRetentionDays("45.9")).toBe(45);
    expect(deliveryRetentionDays("0")).toBe(30);
    expect(deliveryRetentionDays("-5")).toBe(30);
    expect(deliveryRetentionDays("9999")).toBe(730);
  });
});
