import { describe, expect, it } from "vitest";

import { freeTemplateName, nameQualifiers, pandapeRoles, type PandapeListedRole } from "./groups";

const models = (...names: string[]): PandapeListedRole[] =>
  names.map((name, index) => ({ id: index + 1, name, source: "model" }));
const process = (id: number, name: string, usedAt: string | null = null): PandapeListedRole => ({
  id,
  name,
  source: "process",
  usedAt,
});

describe("pandapeRoles", () => {
  it("joins the cases of one role under its code, the plain one first", () => {
    const roles = pandapeRoles(
      models(
        "PCD - CAIXA - ACME 16",
        "CAIXA - ACME 16",
        "CONFIDENCIAL - PCD - CAIXA ACME 16",
        "ESTOQUISTA - ACME 74",
        "MOTORISTA - ACME 39",
      ),
    );
    expect(roles.map((role) => [role.label, role.code, role.ids])).toEqual([
      ["Caixa", "16", [2, 1, 3]],
      ["Estoquista", "74", [4]],
      ["Motorista", "39", [5]],
    ]);
  });

  it("prefers the updated version and joins spellings without a code", () => {
    const roles = pandapeRoles(
      models("CAIXA - LJ NOVA", "(Atualizado) CAIXA - LJ NOVA", "COORDENADOR (A) DE ESTOQUE", "Coordenadora de Estoque"),
    );
    expect(roles.map((role) => [role.label, role.ids])).toEqual([
      ["Caixa - LJ Nova", [2, 1]],
      ["Coordenadora de Estoque", [4, 3]],
    ]);
  });

  it("joins a role written once without its code, but never two codes", () => {
    const roles = pandapeRoles(
      models("PINTOR - ACME 10", "PINTOR", "VENDEDOR - ACME 20", "VENDEDOR - ACME 21", "VENDEDOR"),
    );
    expect(roles.map((role) => [role.code, role.ids])).toEqual([
      ["10", [2, 1]],
      ["20", [3]],
      ["21", [4]],
      [null, [5]],
    ]);
  });

  it("does not take other numbers for role codes", () => {
    const labels = pandapeRoles(
      models(
        "Analista - Nível 2",
        "Coordenador - Nível 2",
        "Gerente - Nível 2",
        "Programa Trainee 2027",
        "CAIXA - ACME 5",
        "PINTOR - ACME 5",
        "GARÇOM - ACME 5",
      ),
    ).map((role) => [role.label, role.code]);
    // A number after a level is part of the name; one code for unrelated roles joins none of them.
    expect(labels).toEqual([
      ["Analista - Nível 2", null],
      ["Caixa", "5"],
      ["Coordenador - Nível 2", null],
      ["Garçom", "5"],
      ["Gerente - Nível 2", null],
      ["Pintor", "5"],
      ["Programa Trainee 2027", null],
    ]);
  });

  it("groups processes by title, newest first, and marks the ones a model covers", () => {
    const roles = pandapeRoles([
      ...models("CAIXA"),
      process(10, "Analista Fiscal", "2026-01-10T00:00:00.000Z"),
      process(11, "Analista  Fiscal - Exclusivo PCD", "2026-09-10T00:00:00.000Z"),
      process(12, "ANALISTA FISCAL", "2026-05-10T00:00:00.000Z"),
      process(13, "[Interna] Caixa"),
    ]);
    expect(roles).toMatchObject([
      { key: "model:1", source: "model", label: "Caixa", hasModel: false },
      {
        key: "process:12",
        label: "Analista Fiscal",
        ids: [12, 10, 11],
        lastUsedAt: "2026-09-10T00:00:00.000Z",
        hasModel: false,
      },
      { key: "process:13", label: "Caixa", hasModel: true, lastUsedAt: null },
    ]);
  });
});

describe("template names", () => {
  it("adds only what the model's name says beyond the title", () => {
    expect(nameQualifiers("Caixa - LJ Nova", "Caixa")).toBe("LJ Nova");
    expect(nameQualifiers("CD - Auxiliar de Picking", "Auxiliar de Picking / Separação")).toBe("CD");
    expect(nameQualifiers("Servente de Limpeza - de Loja / Zeladora - LJ Nova", "Servente de Limpeza / Zeladora")).toBe(
      "Loja, LJ Nova",
    );
    expect(nameQualifiers("Consultor(a) de Operaçãoes", "Consultor(a) de Operações")).toBe("");
    expect(nameQualifiers("Conferente Carga", "Conferente de Carga")).toBe("");
  });

  it("finds a free name", () => {
    const taken = new Set(["caixa", "caixa (16)", "pintor"]);
    expect(freeTemplateName({ name: "Vendedor", code: null }, taken, 200)).toBe("Vendedor");
    expect(freeTemplateName({ name: "Caixa", code: "20" }, taken, 200)).toBe("Caixa (20)");
    expect(freeTemplateName({ name: "Caixa", code: "16" }, taken, 200)).toBe("Caixa (2)");
    expect(freeTemplateName({ name: "Pintor", code: null }, taken, 200)).toBe("Pintor (2)");
    expect(freeTemplateName({ name: "Pintor de paredes", code: null }, new Set(["pintor de"]), 9)).toBe("Pinto (2)");
  });
});
