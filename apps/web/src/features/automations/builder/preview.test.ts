import { describe, expect, it } from "vitest";

import { makeT } from "@/test-support/translator";
import {
  describeAction,
  describeConditions,
  describeGraphWorkflow,
  describeTrigger,
  describeWorkflow,
  graphActionCount,
  type PreviewNames,
} from "./preview";
import type { Action, ConditionNode, Trigger } from "../schema";
import type { WorkflowGraphV2 } from "../definition/schema-v2";

const t = makeT("labels.automations");

const trigger = (event: Trigger["event"]): Trigger => ({ event });

describe("preview — describeTrigger", () => {
  it("renders the event label lower-cased", () => {
    expect(describeTrigger(trigger("application.created"), t)).toBe("a candidate applies");
  });

  it("appends the filter when present", () => {
    expect(
      describeTrigger({ event: "application.created", filter: { jobId: "job-1" } }, t),
    ).toBe('a candidate applies where job is "job-1"');
  });

  it("names the stage and the job a filter stores, instead of keys and ids", () => {
    const names: PreviewNames = {
      stage: (name) => (name === "Interview" ? "Entrevista" : name),
      job: (id) => (id === "job-1" ? "Store manager" : undefined),
    };
    const filter = { jobId: "job-1", toStageId: "3f2b8c1e-0000-4000-8000-000000000000", toStageName: "Interview" };
    expect(describeTrigger({ event: "application.stage_changed", filter }, t, names)).toContain(
      'job is "Store manager" and stage is "Entrevista"',
    );
    const unknown = { jobId: "9d1c8c1e-0000-4000-8000-000000000000" };
    expect(describeTrigger({ event: "application.created", filter: unknown }, t, names)).toBe(
      "a candidate applies where job is one specific job",
    );
  });

  it("keeps a filter key it does not know", () => {
    expect(describeTrigger({ event: "application.created", filter: { channel: "x" } }, t)).toBe(
      'a candidate applies where channel is "x"',
    );
  });

  it("ignores an empty filter object", () => {
    expect(describeTrigger({ event: "interview.scheduled", filter: {} }, t)).toBe("an interview is scheduled");
  });
});

describe("preview — describeConditions", () => {
  it("returns 'always' for empty / undefined", () => {
    expect(describeConditions(undefined, t)).toBe("always");
    expect(describeConditions([], t)).toBe("always");
  });

  it("renders a single leaf", () => {
    const leaf: ConditionNode = {
      type: "leaf",
      field: { kind: "candidate", path: "firstName" },
      op: "eq",
      value: "Ada",
    };
    expect(describeConditions([leaf], t)).toBe('first name equals "Ada"');
  });

  it("renders an AND group", () => {
    const node: ConditionNode = {
      type: "and",
      children: [
        { type: "leaf", field: { kind: "job", path: "seniority" }, op: "eq", value: "junior" },
        { type: "leaf", field: { kind: "ai", path: "score" }, op: "lt", value: 40 },
      ],
    };
    expect(describeConditions([node], t)).toBe('seniority equals "junior" and AI match score is less than 40');
  });

  it("renders is_set without a value", () => {
    const leaf: ConditionNode = {
      type: "leaf",
      field: { kind: "candidate", path: "email" },
      op: "is_set",
      value: null,
    };
    expect(describeConditions([leaf], t)).toBe("email is set");
  });

  it("truncates long values with an ellipsis inside the quotes", () => {
    const long = "x".repeat(120);
    const leaf: ConditionNode = {
      type: "leaf",
      field: { kind: "candidate", path: "headline" },
      op: "contains",
      value: long,
    };
    const out = describeConditions([leaf], t);
    expect(out).toContain("…");
    expect(out.length).toBeLessThan(long.length + 40);
  });
});

describe("preview — describeAction", () => {
  it("summarizes move_stage by target", () => {
    const a: Action = { type: "move_stage", config: { toStageName: "Phone screen" }, continueOnError: false };
    expect(describeAction(a, t)).toBe("move to Phone screen");
  });

  it("shows a built-in stage and a status in the reader's language", () => {
    const names: PreviewNames = { stage: () => "Entrevista", status: () => "Reprovado" };
    const move: Action = { type: "move_stage", config: { toStageName: "Interview" }, continueOnError: false };
    const status: Action = { type: "set_status", config: { status: "rejected" }, continueOnError: false };
    expect(describeAction(move, t, names)).toBe("move to Entrevista");
    expect(describeAction(status, t, names)).toBe("set status to Reprovado");
  });

  it("summarizes set_status", () => {
    const a: Action = { type: "set_status", config: { status: "rejected" }, continueOnError: false };
    expect(describeAction(a, t)).toBe("set status to rejected");
  });

  it("summarizes add_tag", () => {
    const a: Action = { type: "add_tag", config: { label: "vip" }, continueOnError: false };
    expect(describeAction(a, t)).toBe('add the "vip" tag');
  });

  it("summarizes http_request with method + url", () => {
    const a: Action = { type: "http_request", config: { method: "POST", url: "https://x.dev/h" }, continueOnError: false };
    expect(describeAction(a, t)).toBe("POST https://x.dev/h");
  });

  it("summarizes a self-scheduling booking link", () => {
    const a: Action = { type: "send_booking_link", config: {}, continueOnError: false };
    expect(describeAction(a, t)).toBe("send a self-scheduling link to the candidate");
  });

  it("falls back to the catalog label for an unregistered type", () => {
    const a = { type: "ai_decide", config: {}, continueOnError: false } as unknown as Action;
    expect(describeAction(a, t)).toBe("ai: decide");
  });
});

describe("preview — describeWorkflow (full sentence)", () => {
  it("composes when / if / then", () => {
    const out = describeWorkflow(
      {
        trigger: { event: "application.created" },
        conditions: [
          { type: "leaf", field: { kind: "ai", path: "score" }, op: "gte", value: 80 },
        ],
        actions: [{ type: "add_tag", config: { label: "vip" }, continueOnError: true }],
      },
      t,
    );
    expect(out).toBe('When a candidate applies, if AI match score is at least 80, then add the "vip" tag.');
  });

  it("omits the if clause when there are no conditions", () => {
    const out = describeWorkflow(
      {
        trigger: { event: "application.created" },
        conditions: [],
        actions: [{ type: "send_slack", config: { message: "hi" }, continueOnError: true }],
      },
      t,
    );
    expect(out).toBe('When a candidate applies, then send a chat message "hi".');
  });

  it("says 'do nothing' for an empty action list", () => {
    const out = describeWorkflow(
      {
        trigger: { event: "job.published" },
        conditions: [],
        actions: [],
      },
      t,
    );
    expect(out).toBe("When a job is published, then do nothing.");
  });

  it("joins multiple actions with commas + 'and'", () => {
    const out = describeWorkflow(
      {
        trigger: { event: "application.created" },
        conditions: [],
        actions: [
          { type: "set_status", config: { status: "rejected" }, continueOnError: false },
          { type: "add_tag", config: { label: "auto-rejected" }, continueOnError: true },
        ],
      },
      t,
    );
    expect(out).toBe("When a candidate applies, then set status to rejected and add the \"auto-rejected\" tag.");
  });
});

describe("preview — v2 graph summary", () => {
  it("keeps waits, approvals, and branching visible instead of flattening them", () => {
    const graph: WorkflowGraphV2 = {
      schemaVersion: 2,
      entryNodeId: "trigger",
      nodes: [
        { id: "trigger", type: "trigger", event: "application.created" },
        { id: "if", type: "condition", tree: [] },
        { id: "delay", type: "delay", mode: "duration", durationMs: 86_400_000 },
        { id: "approval", type: "approval", eligibleActorIds: [], rule: "any" },
        { id: "wait", type: "wait", kind: "event", eventName: "application.status_changed" },
        { id: "action", type: "action", actionType: "add_tag", toolVersion: 1, failurePolicy: "stop", input: {} },
        { id: "end", type: "end", result: "completed" },
      ],
      edges: [],
    };

    expect(graphActionCount(graph)).toBe(1);
    expect(describeGraphWorkflow(graph, t)).toBe(
      "When a candidate applies, then 1 action, branching, a delay, an approval, an event wait.",
    );
  });
});
