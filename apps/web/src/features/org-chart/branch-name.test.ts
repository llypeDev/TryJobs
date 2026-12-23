import { describe, expect, it } from "vitest";

import { shortBranchName } from "./branch-name";

describe("a branch's short name", () => {
  it("drops the company's name, however each of them is written", () => {
    expect(shortBranchName("Example Retail Ltd - Springfield", "Example Retail Ltd")).toBe("Springfield");
    expect(shortBranchName("EXAMPLE-RETAIL LTD. - SAO JOSE - RS", "Example Retail Ltd")).toBe(
      "SAO JOSE - RS",
    );
    expect(shortBranchName("Móveis Exemplo S/A - Loja 12", "MOVEIS EXEMPLO SA")).toBe("Loja 12");
    expect(shortBranchName("Acme(Centro) Norte", "Acme")).toBe("Centro) Norte");
  });

  it("leaves a name alone when there is nothing of its own to show", () => {
    expect(shortBranchName("Example Retail", "Example Retail")).toBe("Example Retail");
    expect(shortBranchName("Example Retail - ", "Example Retail")).toBe("Example Retail - ");
  });

  it("leaves a name that only starts alike, or belongs to another company", () => {
    expect(shortBranchName("Acmeville", "Acme")).toBe("Acmeville");
    expect(shortBranchName("Store 1", "Acme")).toBe("Store 1");
    expect(shortBranchName("Store 1", null)).toBe("Store 1");
    expect(shortBranchName("Store 1", "—")).toBe("Store 1");
  });
});
