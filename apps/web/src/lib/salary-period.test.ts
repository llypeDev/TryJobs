import { describe, expect, it } from "vitest";

import { initialSalaryPeriod } from "./salary-period";

describe("initialSalaryPeriod", () => {
  it("starts new pay per month", () => {
    expect(initialSalaryPeriod(undefined, false)).toBe("monthly");
    expect(initialSalaryPeriod(null, false)).toBe("monthly");
  });

  it("keeps a saved period", () => {
    expect(initialSalaryPeriod("annual", true)).toBe("annual");
    expect(initialSalaryPeriod("annual", false)).toBe("annual");
    expect(initialSalaryPeriod("hourly", true)).toBe("hourly");
  });

  it("reads an amount saved without a period per year, as the job page shows it", () => {
    expect(initialSalaryPeriod(null, true)).toBe("annual");
  });
});
