import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { candidates } from "@tryjobs/db";

import {
  candidateScopeSql,
  isUnrestrictedScope,
  jobScopeSql,
  jobVisibleUnderScope,
  taskScopeSql,
  type WorkspaceSearchActor,
} from "./scope";

const ALL = { jobAccess: "all" as const, departments: [], regions: [] };
const dialect = new PgDialect();

function actor(scope: WorkspaceSearchActor["scope"]): WorkspaceSearchActor {
  return {
    workspaceId: "ws-1",
    userId: "user-1",
    permissions: ["jobs:view", "candidates:view", "tasks:read", "members:read"],
    scope,
  };
}

function compile(sqlChunk: Parameters<PgDialect["sqlToQuery"]>[0]) {
  return dialect.sqlToQuery(sqlChunk);
}

describe("isUnrestrictedScope", () => {
  it("is unrestricted only when every axis is open", () => {
    expect(isUnrestrictedScope(ALL)).toBe(true);
    expect(isUnrestrictedScope({ ...ALL, departments: ["Eng"] })).toBe(false);
    expect(isUnrestrictedScope({ ...ALL, regions: ["EMEA"] })).toBe(false);
    expect(isUnrestrictedScope({ ...ALL, jobAccess: "assigned" })).toBe(false);
  });
});

describe("jobVisibleUnderScope", () => {
  it("allows every job for an unrestricted scope, even without a department", () => {
    expect(
      jobVisibleUnderScope(ALL, { department: null, region: null, confidential: false }, false),
    ).toBe(true);
  });

  it("matches department case-insensitively and rejects a missing department", () => {
    const scope = { ...ALL, departments: ["engineering"] };
    expect(
      jobVisibleUnderScope(scope, { department: "Engineering", region: null, confidential: false }, false),
    ).toBe(true);
    expect(
      jobVisibleUnderScope(scope, { department: "Sales", region: null, confidential: false }, false),
    ).toBe(false);
    expect(
      jobVisibleUnderScope(scope, { department: null, region: null, confidential: false }, false),
    ).toBe(false);
  });

  it("applies region as its own allow-list alongside department", () => {
    const scope = { ...ALL, departments: ["Engineering"], regions: ["EMEA"] };
    expect(
      jobVisibleUnderScope(scope, { department: "Engineering", region: "emea", confidential: false }, false),
    ).toBe(true);
    expect(
      jobVisibleUnderScope(scope, { department: "Engineering", region: "APAC", confidential: false }, false),
    ).toBe(false);
  });

  it("requires hiring-team membership for assigned job access", () => {
    const scope = { ...ALL, jobAccess: "assigned" as const };
    expect(
      jobVisibleUnderScope(scope, { department: null, region: null, confidential: false }, false),
    ).toBe(false);
    expect(
      jobVisibleUnderScope(scope, { department: null, region: null, confidential: false }, true),
    ).toBe(true);
  });

  it("lets unit access through on a hiring-team row or a job in the member's units", () => {
    const scope = { ...ALL, jobAccess: "unit" as const };
    const job = { department: null, region: null, confidential: false };
    expect(jobVisibleUnderScope(scope, job, false, false)).toBe(false);
    expect(jobVisibleUnderScope(scope, job, true, false)).toBe(true);
    expect(jobVisibleUnderScope(scope, job, false, true)).toBe(true);
    // The org chart never widens a role limited to assigned jobs.
    expect(
      jobVisibleUnderScope({ ...ALL, jobAccess: "assigned" }, job, false, true),
    ).toBe(false);
    // Department and region lists still apply on top.
    expect(
      jobVisibleUnderScope({ ...scope, departments: ["Sales"] }, job, false, true),
    ).toBe(false);
  });

  it("opens a confidential job to its hiring team, or by clearance, for every role", () => {
    const job = { department: "Sales", region: "EMEA", confidential: true };
    const unit = { ...ALL, jobAccess: "unit" as const };
    // Access to every job is not access to this one.
    expect(jobVisibleUnderScope(ALL, job, false)).toBe(false);
    expect(jobVisibleUnderScope(ALL, job, true)).toBe(true);
    expect(jobVisibleUnderScope(ALL, job, false, false, "permitted")).toBe(true);
    // Clearance lifts confidentiality and nothing else: the scope still decides.
    expect(jobVisibleUnderScope(unit, job, false, true)).toBe(false);
    expect(jobVisibleUnderScope(unit, job, true, false)).toBe(true);
    expect(jobVisibleUnderScope(unit, job, false, true, "permitted")).toBe(true);
    expect(jobVisibleUnderScope(unit, job, false, false, "permitted")).toBe(false);
    expect(jobVisibleUnderScope({ ...ALL, departments: ["Finance"] }, job, true)).toBe(false);
    // The person it replaces is out, on the team or not, whatever the role.
    expect(jobVisibleUnderScope(ALL, job, true, true, "excluded")).toBe(false);
    // None of this touches an ordinary job.
    expect(jobVisibleUnderScope(ALL, { ...job, confidential: false }, false, false, "excluded")).toBe(true);
  });

  it("does not let a region match satisfy a department list", () => {
    const scope = { ...ALL, departments: ["Engineering"] };
    expect(
      jobVisibleUnderScope(scope, { department: null, region: "Engineering", confidential: false }, false),
    ).toBe(false);
  });
});

describe("SQL scope predicates", () => {
  it("asks an unrestricted actor only about confidential jobs", () => {
    const job = compile(jobScopeSql(actor(ALL)));
    expect(job.sql).toContain('"jobs"."confidential" = false or');
    expect(job.sql).toContain('"job_hiring_team"');
    expect(job.sql).toContain('"jobs"."replaces_person_id"');
    // No department, region or org chart rule comes with it.
    expect(job.sql).not.toContain('"jobs"."department"');
    expect(job.sql).not.toContain('"org_units"');
    for (const scope of [
      candidateScopeSql(actor(ALL), candidates.id),
      taskScopeSql(actor(ALL))!,
    ]) {
      expect(compile(scope).sql).toContain('"jobs"."confidential" and not');
    }
  });

  it("restricts jobs with lowercase department and region lists and the assigned check", () => {
    const scope = {
      jobAccess: "assigned" as const,
      departments: ["Engineering"],
      regions: ["EMEA"],
    };
    const { sql: text, params } = compile(jobScopeSql(actor(scope))!);
    expect(text).toContain('lower("jobs"."department") in');
    expect(text).toContain('lower("jobs"."job_location_region") in');
    expect(text).toContain('"job_hiring_team"');
    expect(params).toEqual(
      expect.arrayContaining(["engineering", "emea", "user-1", "ws-1"]),
    );
  });

  it("adds the org chart to the assigned check for unit access, and only then", () => {
    const unit = compile(jobScopeSql(actor({ ...ALL, jobAccess: "unit" }))!);
    expect(unit.sql).toContain('"job_hiring_team"');
    expect(unit.sql).toContain('"org_units"');
    expect(unit.sql).toContain('"jobs"."org_unit_id"');
    expect(isUnrestrictedScope({ ...ALL, jobAccess: "unit" })).toBe(false);

    const assigned = compile(jobScopeSql(actor({ ...ALL, jobAccess: "assigned" }))!);
    expect(assigned.sql).not.toContain('"org_units"');
  });

  it("routes candidate visibility through an in-scope application", () => {
    const { sql: text } = compile(
      candidateScopeSql(actor({ ...ALL, departments: ["Eng"] }), candidates.id)!,
    );
    expect(text.startsWith("(exists (select 1 from")).toBe(true);
    expect(text).toContain('"applications"."candidate_id" = "candidates"."id"');
    expect(text).toContain('"jobs"."deleted_at" is null');
  });

  it("keeps a candidate visible to the restricted user who created it", () => {
    const { sql: text } = compile(
      candidateScopeSql(actor({ ...ALL, departments: ["Eng"] }), candidates.id)!,
    );
    expect(text).toContain("'candidate.created'");
    expect(text).toContain('"audit_logs"."resource_id" = "candidates"."id"::text');
    expect(text).toContain('"audit_logs"."actor_id" =');
    expect(text).toContain('not exists (select 1 from "applications"');
  });

  it("keeps owned and created tasks visible alongside the linked-job paths", () => {
    const { sql: text, params } = compile(
      taskScopeSql(actor({ ...ALL, departments: ["Eng"] }))!,
    );
    expect(text).toContain('"tasks"."owner_id" =');
    expect(text).toContain('"tasks"."created_by_id" =');
    expect(text).toContain('"tasks"."job_id"');
    expect(text).toContain('"tasks"."application_id"');
    expect(text).toContain('"tasks"."candidate_id"');
    expect(params).toContain("user-1");
  });
});
