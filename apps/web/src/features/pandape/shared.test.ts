import { describe, expect, it } from "vitest";

import { planPipeline } from "./pipeline";
import {
  distinctFolderNames,
  findPandapeColumns,
  tryjobsStatusForPandape,
  pandapeDescriptionHtml,
  pandapeStatusKey,
  suggestPandapeStageKinds,
} from "./shared";

describe("suggestPandapeStageKinds", () => {
  /** The suggestions for some processes, each one a list of stage names in order. */
  const suggest = (...processes: string[][]) =>
    Object.fromEntries(
      suggestPandapeStageKinds(processes.map((names) => names.map((name, sort) => ({ name, sort })))),
    );

  it.each([
    ["Lead", "applied"],
    ["Inscritos", "applied"],
    ["Triagem de currículos", "screening"],
    ["Teste online", "screening"],
    ["Pesquisa PI", "screening"],
    ["Análise / PI", "screening"],
    ["Exame de inglês", "screening"],
    ["Exame admissional", "custom"],
    ["PI / Entrevista", "interview"],
    ["Entrevista com gestor", "interview"],
    ["ENTERVISTA ONLINE", "interview"],
    ["Proposta", "offer"],
    ["Contratados", "hired"],
    ["Admissão", "hired"],
    ["Descartados", "rejected"],
    ["Reprovados", "rejected"],
    ["Avaliação técnica", "screening"],
    ["Recusaram o convite", "custom"],
    ["Banco de reserva", "custom"],
  ])("%s → %s", (name, kind) => {
    expect(Object.values(suggest([name]))).toEqual([kind]);
  });

  it("never sends candidates back to a phase they left", () => {
    expect(
      suggest(["Inscritos", "Avaliação", "Candidatos aptos", "Entrevista", "Avaliação final", "Proposta", "Entrevista RH"]),
    ).toEqual({
      inscritos: "applied",
      avaliacao: "screening",
      "candidatos aptos": "custom",
      entrevista: "interview",
      "avaliacao final": "custom",
      proposta: "offer",
      "entrevista rh": "interview",
    });
  });

  it("goes by where a stage usually is", () => {
    const before = ["Inscritos", "Pré-selecionado", "Entrevista"];
    const after = ["Inscritos", "Entrevista", "Pré-selecionado"];
    expect(suggest(before, before, after)["pre selecionado"]).toBe("screening");
    expect(suggest(before, after, after)["pre selecionado"]).toBe("custom");
    expect(suggest(before, after)["pre selecionado"]).toBe("custom");
  });

  it("takes the last hired stage of a process as the outcome", () => {
    expect(suggest(["Proposta", "Admissão", "Contratados"])).toEqual({
      proposta: "offer",
      admissao: "custom",
      contratados: "hired",
    });
  });
});

describe("vacancy statuses", () => {
  it("imports ended processes closed and everything else as drafts", () => {
    expect([1, 2, 5, 6].map(tryjobsStatusForPandape)).toEqual(["draft", "draft", "draft", "draft"]);
    expect([3, 4, 7].map(tryjobsStatusForPandape)).toEqual(["closed", "closed", "closed"]);
    expect(pandapeStatusKey(2)).toBe("published");
    expect(pandapeStatusKey(99)).toBe("unknown");
  });
});

describe("planPipeline", () => {
  it("keeps Pandapé order, moves terminal stages last and uses the confirmed kinds", () => {
    const stages = planPipeline(
      [
        { name: "Contratados", sort: 4 },
        { name: "Inscritos", sort: 1 },
        { name: "Descartados", sort: 5 },
        { name: "PI / Entrevista", sort: 2 },
        { name: "Lead", sort: 0 },
      ],
      { Lead: "custom" },
    );
    expect(stages.map((stage) => [stage.name, stage.kind])).toEqual([
      ["Lead", "custom"],
      ["Inscritos", "applied"],
      ["PI / Entrevista", "interview"],
      ["Contratados", "hired"],
      ["Descartados", "rejected"],
    ]);
  });

  it("adds the stages every job needs and makes names unique", () => {
    const stages = planPipeline(
      [
        { name: "Etapa", sort: 1 },
        { name: "etapa", sort: 2 },
      ],
      { Etapa: "rejected", etapa: "rejected" },
    );
    expect(stages.map((stage) => stage.kind)).toEqual(["applied", "rejected", "rejected", "hired"]);
    expect(new Set(stages.map((stage) => stage.name.toLowerCase())).size).toBe(stages.length);
  });
});

describe("helpers", () => {
  it("lists distinct folder names in first-seen order", () => {
    expect(
      distinctFolderNames([
        [
          { name: "Inscritos", sort: 1 },
          { name: "Contratados", sort: 3 },
        ],
        [
          { name: " Inscritos ", sort: 1 },
          { name: "Entrevista", sort: 2 },
        ],
      ]),
    ).toEqual(["Inscritos", "Entrevista", "Contratados"]);
  });

  it("turns plain text descriptions into paragraphs and keeps HTML", () => {
    expect(pandapeDescriptionHtml("Linha 1\nLinha 2\n\n<Atenção> & cia")).toBe(
      "<p>Linha 1<br>Linha 2</p><p>&lt;Atenção&gt; &amp; cia</p>",
    );
    expect(pandapeDescriptionHtml("<p>Já em HTML</p>")).toBe("<p>Já em HTML</p>");
    expect(pandapeDescriptionHtml(null)).toBe("");
  });

  it("finds process and stage columns", () => {
    expect(findPandapeColumns(["Nome", "Vaga", "Etapa atual"])).toEqual({ vacancy: 1, stage: 2 });
  });
});
