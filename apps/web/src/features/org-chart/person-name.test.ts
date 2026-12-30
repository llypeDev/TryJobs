import { describe, expect, it } from "vitest";

import { readableName } from "./person-name";

describe("readableName", () => {
  it("writes a name stored in capitals as people do", () => {
    expect(readableName("MARIA DE LOURDES DOS SANTOS E SILVA")).toBe(
      "Maria de Lourdes dos Santos e Silva",
    );
    expect(readableName("  ÂNGELA   D'ÁVILA-NUÑEZ ")).toBe("Ângela D'Ávila-Nuñez");
    expect(readableName("DE PAULA")).toBe("De Paula");
  });

  it("leaves a name someone wrote alone", () => {
    expect(readableName("Ana  McDonald ")).toBe("Ana McDonald");
    expect(readableName("bell hooks")).toBe("bell hooks");
  });

  it("has nothing to say about an empty name", () => {
    expect(readableName("  ")).toBe("");
  });
});
