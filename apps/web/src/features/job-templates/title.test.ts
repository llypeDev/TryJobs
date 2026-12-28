import { describe, expect, it } from "vitest";

import { foldTitle, jobTitleKey } from "./title";

describe("job titles", () => {
  it("folds what people type for a search", () => {
    expect(foldTitle("  Consultor(a)  de VENDAS – Móveis ")).toBe("consultor a de vendas moveis");
    expect(foldTitle(null)).toBe("");
  });

  it("recognises one role in different spellings", () => {
    const same = [
      ["CONSULTOR (A) DE VENDAS", "Consultora de Venda"],
      ["Desenvolvedor(a) Fullstack Júnior", "DESENVOLVEDOR FULLSTACK JR"],
      ["Analista de Dados (Planejamento Comercial)", "Analista de Dados - Planejamento Comercial"],
      ["Coordenador(a) Administrativo", "Coordenadora Administrativa"],
      ["Supervisor de Operações", "Supervisor(a) Operação"],
      ["Vendedores Externos", "Vendedor(a) Externo"],
      ["Store Managers", "Store Manager"],
      ["Head of Sales", "Sales Head"],
    ] as const;
    for (const [a, b] of same) expect(jobTitleKey(a), `${a} = ${b}`).toBe(jobTitleKey(b));
  });

  it("keeps different roles apart", () => {
    const different = [
      ["Analista de Compras JR", "Analista de Compras PL"],
      ["Auxiliar de Limpeza", "Auxiliar de Limpeza II"],
      ["Conferente de Carga", "Conferente de Cargo"],
      ["Estagiário de Dados", "Estágio"],
    ] as const;
    for (const [a, b] of different) expect(jobTitleKey(a), `${a} ≠ ${b}`).not.toBe(jobTitleKey(b));
    expect(jobTitleKey("(a) de")).toBe("");
  });
});
