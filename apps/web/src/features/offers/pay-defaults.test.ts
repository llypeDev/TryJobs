import { describe, expect, it } from "vitest";
import { offerPayDefaults } from "./pay-defaults";

describe("offer pay suggestions", () => {
  const job = { salaryMin: 40, salaryMax: 60, currency: "BRL" };

  it.each(["hourly", null])("does not reuse the amount for %s pay", (salaryPeriod) => {
    expect(offerPayDefaults({ ...job, salaryPeriod })).toEqual({
      salaryAmount: null, salaryPeriod: null, currency: null, salaryRange: null,
    });
  });

  it.each(["annual", "monthly"])("keeps %s amounts and units together", (salaryPeriod) => {
    expect(offerPayDefaults({ ...job, salaryPeriod })).toMatchObject({
      salaryAmount: 50, salaryPeriod, currency: "BRL",
    });
  });
});
