import { describe, expect, it } from "vitest";

import { normalizePortalLoginTags, resolvePortalLoginTags } from "./portal-login-tags";

describe("normalizePortalLoginTags", () => {
  it("reads a comma-separated field", () => {
    expect(normalizePortalLoginTags(" Vendas,  Logística ,, vendas\nCrediário ")).toEqual([
      "Vendas",
      "Logística",
      "Crediário",
    ]);
  });

  it("keeps at most six tags of forty characters", () => {
    const tags = normalizePortalLoginTags(["a", "b", "c", "d", "e", "f", "g", "x".repeat(60)]);
    expect(tags).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(normalizePortalLoginTags(["x".repeat(60)])[0]).toHaveLength(40);
  });

  it("ignores anything that is not text", () => {
    expect(normalizePortalLoginTags(null)).toEqual([]);
    expect(normalizePortalLoginTags([1, null, "Lojas"])).toEqual(["Lojas"]);
  });
});

describe("resolvePortalLoginTags", () => {
  const base = { enabled: true, custom: null, departments: ["Vendas"], examples: ["Engenharia"] };

  it("shows nothing when turned off", () => {
    expect(resolvePortalLoginTags({ ...base, enabled: false, custom: ["Lojas"] })).toEqual([]);
  });

  it("prefers the workspace's own tags", () => {
    expect(resolvePortalLoginTags({ ...base, custom: ["Lojas", "Crediário"] })).toEqual(["Lojas", "Crediário"]);
  });

  it("falls back to open departments, then to the examples", () => {
    expect(resolvePortalLoginTags(base)).toEqual(["Vendas"]);
    expect(resolvePortalLoginTags({ ...base, departments: [] })).toEqual(["Engenharia"]);
  });
});
