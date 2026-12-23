import { describe, expect, it } from "vitest";

import type { CustomFieldDefinitionView } from "@/features/custom-fields/shared";
import { applicationStatusLabel, stageLabel } from "@/features/pipeline/stage-label";
import { translatorFor } from "@/i18n/translator";

import { directoryCsv, type DirectoryCsvLabels, type DirectoryCsvRow } from "./directory-csv";

function labelsIn(locale: string): DirectoryCsvLabels {
  const column = translatorFor(locale, "candidates.table");
  const stages = translatorFor(locale, "labels.pipeline.stages");
  const statuses = translatorFor(locale, "ui.statusBadge");
  return {
    column,
    stage: (name) => stageLabel(name, stages),
    status: (status) => applicationStatusLabel(status, statuses),
    source: (source) => source,
    yes: "Sim",
    no: "Não",
  };
}

const row: DirectoryCsvRow = {
  fullName: "Ana Teste",
  email: "ana@example.test",
  phone: null,
  location: "Porto Alegre",
  role: "Vendas",
  department: null,
  stage: "Interview",
  status: "active",
  source: "Indicação",
  tags: ["líder", "loja"],
  appliedAt: new Date("2026-12-01T23:30:00.000Z"),
  customFields: { remote: true },
};

const remote: CustomFieldDefinitionView = {
  id: "field-remote",
  entity: "candidate",
  key: "remote",
  label: "Aceita remoto",
  type: "checkbox",
  options: [],
  required: false,
  helpText: null,
  isPublic: false,
  position: 0,
  archived: false,
};

describe("directoryCsv", () => {
  it("writes headers and built-in values in the reader's language", () => {
    const [header, first] = directoryCsv([row], [remote], labelsIn("pt-BR"));
    expect(header).toHaveLength(12);
    expect(header!.slice(0, 3)).toEqual(["Nome completo", "E-mail", "Telefone"]);
    expect(header!.at(-1)).toBe("Aceita remoto");
    expect(first).toEqual([
      "Ana Teste",
      "ana@example.test",
      "",
      "Porto Alegre",
      "Vendas",
      "",
      "Entrevista",
      "Ativo",
      "Indicação",
      "líder; loja",
      "2026-12-01",
      "Sim",
    ]);
  });

  it("shows a stage stored in Portuguese in English to an English reader", () => {
    const [, first] = directoryCsv([{ ...row, stage: "Entrevista" }], [], labelsIn("en"));
    expect(first![6]).toBe("Interview");
  });

  it("leaves unknown values empty", () => {
    const [, first] = directoryCsv(
      [{ ...row, stage: null, status: null, source: null, tags: [], appliedAt: null }],
      [],
      labelsIn("pt-BR"),
    );
    expect(first!.slice(6)).toEqual(["", "", "", "", ""]);
  });
});
