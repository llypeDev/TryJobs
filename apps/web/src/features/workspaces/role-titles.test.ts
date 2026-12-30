import { describe, expect, it } from "vitest";

import { roleSuggester } from "./role-titles";

describe("roleSuggester", () => {
  const suggest = roleSuggester([
    { key: "admin", jobTitles: [] },
    { key: "store", jobTitles: ["Gerente"] },
    { key: "regional", jobTitles: ["gerente regional*"] },
    { key: "any-manager", jobTitles: ["gerente*"] },
  ]);

  it("suggests the role with the most specific rule for the job title", () => {
    expect(suggest("GERENTE")).toBe("store");
    expect(suggest("Gerente Regional II")).toBe("regional");
    expect(suggest("Gerente Trainee")).toBe("any-manager");
  });

  it("suggests nothing for a job title no role lists", () => {
    expect(suggest("Vendedor")).toBeNull();
    expect(suggest("")).toBeNull();
    expect(suggest(null)).toBeNull();
  });
});
