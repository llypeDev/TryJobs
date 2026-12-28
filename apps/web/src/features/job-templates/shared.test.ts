import { describe, expect, it } from "vitest";

import { suggestJobTemplate, type JobTemplateOption } from "./shared";

const option = (id: string, name: string, more: Partial<JobTemplateOption> = {}): JobTemplateOption => ({
  id,
  name,
  title: name,
  roleCode: null,
  department: null,
  ...more,
});

describe("suggestJobTemplate", () => {
  const cashier = option("cashier", "Cashier");
  const opening = option("opening", "Cashier (New Store)", { title: "Cashier" });

  it("prefers the template named after the role over its variations", () => {
    expect(suggestJobTemplate([opening, cashier], { title: "CASHIER" })?.id).toBe("cashier");
  });

  it("falls back to the job title of a template with its own name", () => {
    expect(suggestJobTemplate([opening], { title: "cashier" })?.id).toBe("opening");
  });

  it("leaves the choice to the person when two fit equally well", () => {
    const north = option("north", "Analyst North", { title: "Analyst", department: "North" });
    const south = option("south", "Analyst South", { title: "Analyst", department: "South" });
    expect(suggestJobTemplate([north, south], { title: "Analyst" })).toBeNull();
    expect(suggestJobTemplate([north, south], { title: "Analyst", department: "south " })?.id).toBe("south");
  });

  it("suggests nothing without a title or a match", () => {
    expect(suggestJobTemplate([cashier], { title: " " })).toBeNull();
    expect(suggestJobTemplate([cashier], { title: "Driver" })).toBeNull();
  });
});
