import { describe, expect, it } from "vitest";

import { isShouting, readableHeading, readableTitle, splitDescription } from "./text";

describe("Pandapé titles", () => {
  it("lowers titles written in capitals and keeps initials", () => {
    expect(readableTitle("OPERADOR (A) DE CAIXA JR - LJ NOVA")).toBe("Operador(a) de Caixa JR - LJ Nova");
    expect(readableTitle("AUXILIAR DE LIMPEZA II")).toBe("Auxiliar de Limpeza II");
    expect(readableTitle("ANALISTA LÓGICO/ELÉTRICO DE TI")).toBe("Analista Lógico/Elétrico de TI");
    expect(readableTitle("COBRADOR (A)EXTERNO")).toBe("Cobrador(a) Externo");
  });

  it("only tidies a title already in mixed case", () => {
    expect(readableTitle("  Consultor  (A) QQ   Premium ")).toBe("Consultor(a) QQ Premium");
    expect(readableTitle("Aprendiz _ ADM")).toBe("Aprendiz - ADM");
    expect(readableTitle(null)).toBe("");
  });

  it("reads a heading as a sentence", () => {
    expect(readableHeading("REQUISITOS E QUALIFICAÇÕES:")).toBe("Requisitos e qualificações");
    expect(readableHeading("Você se destaca se:")).toBe("Você se destaca se");
    expect(isShouting("VENDEDOR(a)")).toBe(true);
    expect(isShouting("A")).toBe(false);
  });
});

describe("splitDescription", () => {
  it("splits at the headings and turns bullets into lists", () => {
    const text = [
      "Já pensou em trabalhar aqui?",
      "Somos a Acme.",
      "",
      "RESPONSABILIDADES:",
      "-Atender clientes; ",
      "- Abrir & fechar o caixa;",
      "",
      "Você se destaca se:",
      "• Conhece <varejo>.",
    ].join("\r\n");
    expect(splitDescription(text)).toEqual({
      introduction: "<p>Já pensou em trabalhar aqui?</p><p>Somos a Acme.</p>",
      sections: [
        {
          title: "Responsabilidades",
          body: "<ul><li>Atender clientes</li><li>Abrir &amp; fechar o caixa</li></ul>",
        },
        { title: "Você se destaca se", body: "<ul><li>Conhece &lt;varejo&gt;.</li></ul>" },
      ],
    });
  });

  it("reads lost emoji, lines closed by semicolons and headings without a colon", () => {
    const { introduction, sections } = splitDescription(
      [
        "Principais Responsabilidades",
        "Organizar o estoque;",
        "Conferir as notas.",
        "",
        "?? OFERECEMOS",
        "? Vale-transporte;",
        "? Plano de saúde.",
        "",
        "Quem buscamos?",
        "Pessoas curiosas.",
      ].join("\n"),
    );
    expect(introduction).toBe("");
    expect(sections).toEqual([
      { title: "Principais Responsabilidades", body: "<ul><li>Organizar o estoque</li><li>Conferir as notas.</li></ul>" },
      { title: "Oferecemos", body: "<ul><li>Vale-transporte</li><li>Plano de saúde.</li></ul>" },
      { title: "Quem buscamos?", body: "<p>Pessoas curiosas.</p>" },
    ]);
  });

  it("does not take values in capitals or a question to the reader for headings", () => {
    const { introduction, sections } = splitDescription(
      ["Se identificou com os nossos valores?", "Venha!", "RESPEITO", "CONFIANÇA", "Todos os dias."].join("\n"),
    );
    expect(sections).toEqual([]);
    expect(introduction).toBe(
      "<p>Se identificou com os nossos valores?</p><p>Venha!</p><ul><li>RESPEITO</li><li>CONFIANÇA</li></ul><p>Todos os dias.</p>",
    );
  });

  it("joins a broken item and two headings in a row", () => {
    expect(
      splitDescription("Atividades:\nRotina:\n- Cuidar da vitrine e\ndos preços\nPrazo: até sexta").sections,
    ).toEqual([
      {
        title: "Atividades - Rotina",
        body: "<ul><li>Cuidar da vitrine e dos preços</li></ul><p>Prazo: até sexta</p>",
      },
    ]);
  });

  it("keeps a group name that is too long for the title inside the section", () => {
    const group = `Atividades ${"x".repeat(70)}`;
    const own = `Rotina ${"y".repeat(70)}`;
    expect(splitDescription(`${group}:\n${own}:\n- Cuidar da vitrine`).sections).toEqual([
      { title: own, body: `<p>${group}</p><ul><li>Cuidar da vitrine</li></ul>` },
    ]);
  });

  it("returns HTML whole and nothing for an empty text", () => {
    expect(splitDescription("<p>Pronto</p>")).toEqual({ introduction: "<p>Pronto</p>", sections: [] });
    expect(splitDescription("  ")).toEqual({ introduction: "", sections: [] });
  });
});
