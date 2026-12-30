import { describe, expect, it } from "vitest";

import { defaultTemplateStages, parseTemplateStages } from "@/features/job-templates/stages";

import { folderChoices, templateStages, type FolderChoice } from "./stages";

const folder = (name: string, sort: number) => ({ name, sort });
const store = [
  folder("Descartados", 10_000),
  folder("Lead", 1),
  folder("Inscritos", 2),
  folder("pi / entrevista", 3),
  folder("Contratados", 9_999),
];
const byKey = (choices: readonly FolderChoice[]) => new Map(choices.map((choice) => [choice.key, choice]));

describe("Pandapé folders as template stages", () => {
  it("lists each folder once, with the nicest spelling and a suggestion", () => {
    const choices = folderChoices([
      store,
      [folder("PI /  ENTREVISTA", 3), folder("Inscritos", 2), folder("PROPOSTA SALARIAL", 7)],
      [folder("PI / Entrevista", 5), folder("PI / Entrevista", 6)],
    ]);
    expect(choices).toEqual([
      { key: "lead", name: "Lead", kind: "skip", uses: 1 },
      { key: "inscritos", name: "Inscritos", kind: "applied", uses: 2 },
      { key: "pi entrevista", name: "PI / Entrevista", kind: "interview", uses: 3 },
      { key: "proposta salarial", name: "Proposta salarial", kind: "offer", uses: 1 },
      { key: "contratados", name: "Contratados", kind: "hired", uses: 1 },
      { key: "descartados", name: "Descartados", kind: "rejected", uses: 1 },
    ]);
  });

  it("builds a pipeline the template accepts, outcomes last", () => {
    const stages = templateStages(store, byKey(folderChoices([store])));
    expect(stages?.map(({ name, kind }) => [name, kind])).toEqual([
      ["Inscritos", "applied"],
      ["PI / entrevista", "interview"],
      ["Contratados", "hired"],
      ["Descartados", "rejected"],
    ]);
    expect(parseTemplateStages(stages)).toEqual({ ok: true, stages });
  });

  it("suggests from the place of a folder too, not only from its name", () => {
    const choices = byKey(folderChoices([[...store, folder("Avaliação final", 4)]]));
    expect(choices.get("avaliacao final")?.kind).toBe("custom");
  });

  it("joins folders given one name and drops the ones left out", () => {
    const choices = folderChoices([[...store, folder("Entrevista gestor", 4)]]).map((choice): FolderChoice => {
      if (choice.key === "entrevista gestor") return { ...choice, name: "PI / Entrevista" };
      if (choice.key === "pi entrevista") return { ...choice, name: "PI / Entrevista" };
      return choice.key === "contratados" ? { ...choice, kind: "skip" } : choice;
    });
    const stages = templateStages([...store, folder("Entrevista gestor", 4)], byKey(choices));
    // Every pipeline can hire: the stage left out comes back as the standard one.
    const hired = defaultTemplateStages().find((stage) => stage.kind === "hired")!.name;
    expect(stages?.map((stage) => stage.name)).toEqual(["Inscritos", "PI / Entrevista", "Descartados", hired]);
  });

  it("follows the default pipeline when nothing is left or nothing differs", () => {
    expect(templateStages([folder("Lead", 1)], byKey(folderChoices([[folder("Lead", 1)]])))).toBeNull();
    const same = defaultTemplateStages();
    const folders = same.map((stage, index) => folder(stage.name, index));
    const choices = same.map((stage) => ({ key: stage.name.toLowerCase(), name: stage.name, kind: stage.kind, uses: 1 }));
    expect(templateStages(folders, byKey(choices as FolderChoice[]))).toBeNull();
  });
});
