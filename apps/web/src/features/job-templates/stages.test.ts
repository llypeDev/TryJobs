import { describe, expect, it } from "vitest";
import { DEFAULT_PIPELINE_STAGES } from "@tryjobs/db/stage-kind";

import { MAX_TEMPLATE_STAGES } from "./shared";
import {
  defaultTemplateStages,
  isDefaultPipeline,
  parseTemplateStages,
  readTemplateStages,
  stageColorForKind,
  templateStageIssue,
  templateStagesFromJob,
} from "./stages";

const stage = (name: string, kind: "applied" | "screening" | "interview" | "hired" | "rejected" | "custom") => ({
  name,
  kind,
  color: "#112233",
});

describe("template stages", () => {
  it("follows the default pipeline when nothing is stored", () => {
    for (const empty of [null, undefined, "", "  ", "null", [], "[]"]) {
      expect(parseTemplateStages(empty)).toEqual({ ok: true, stages: null });
    }
  });

  it("cleans names, fills colours and puts outcomes last", () => {
    const parsed = parseTemplateStages([
      stage("Hired", "hired"),
      { name: "  New   people ", kind: "applied" },
      { name: "Talk", kind: "interview", color: "red" },
    ]);
    expect(parsed).toEqual({
      ok: true,
      stages: [
        { name: "New people", kind: "applied", color: stageColorForKind("applied") },
        { name: "Talk", kind: "interview", color: stageColorForKind("interview") },
        stage("Hired", "hired"),
      ],
    });
  });

  it("explains the rule a list breaks", () => {
    expect(templateStageIssue([stage("A", "applied"), stage(" ", "custom")])).toEqual({ code: "emptyName", index: 1 });
    expect(templateStageIssue([stage("Talk", "applied"), stage("talk ", "custom")])).toEqual({
      code: "duplicateName",
      index: 1,
    });
    expect(templateStageIssue([stage("Hired", "hired")])).toEqual({ code: "noActiveStage" });
    expect(
      templateStageIssue(Array.from({ length: MAX_TEMPLATE_STAGES + 1 }, (_, index) => stage(`S${index}`, "custom"))),
    ).toEqual({ code: "tooMany" });
    expect(parseTemplateStages("{broken")).toEqual({ ok: false, issue: null });
    expect(parseTemplateStages([{ name: "A", kind: "unknown" }])).toEqual({ ok: false, issue: null });
  });

  it("reads unusable stored stages as the default pipeline", () => {
    expect(readTemplateStages([stage("Hired", "hired")])).toBeNull();
    expect(readTemplateStages({ not: "a list" })).toBeNull();
  });

  it("keeps a job's own pipeline and drops the default one", () => {
    expect(isDefaultPipeline(defaultTemplateStages())).toBe(true);
    expect(templateStagesFromJob(DEFAULT_PIPELINE_STAGES.map((entry) => ({ ...entry, color: null })))).toBeNull();
    const own = [stage("Applied", "applied"), stage("Trial day", "custom"), stage("Hired", "hired")];
    expect(templateStagesFromJob(own)).toEqual(own);
  });
});
