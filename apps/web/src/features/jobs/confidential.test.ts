import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@tryjobs/db", () => ({ db: {}, applications: {}, interviews: {}, jobs: {}, offers: {} }));

import { eventJobReference } from "./confidential";

const A = "0b8f6f0e-6f0b-4d55-9d43-3d0f8a0c1a11";
const B = "1c9a7a1f-7a1c-4e66-8e54-4e1a9b1d2b22";
const C = "2d0b8b2a-8b2d-4f77-9f65-5f2b0c2e3c33";

describe("eventJobReference", () => {
  it("reads the job from wherever a payload names it", () => {
    expect(eventJobReference({ job: { id: A } }).jobIds).toEqual([A]);
    expect(eventJobReference({ jobId: A }).jobIds).toEqual([A]);
    expect(eventJobReference({ application: { id: B, jobId: A } })).toMatchObject({
      jobIds: [A],
      applicationIds: [B],
    });
    expect(eventJobReference({ interview: { id: C, applicationId: B, jobId: A } })).toEqual({
      jobIds: [A],
      applicationIds: [B],
      interviewIds: [C],
      offerIds: [],
    });
    expect(eventJobReference({ offer: { id: C, applicationId: B } })).toMatchObject({
      applicationIds: [B],
      offerIds: [C],
    });
    // Any entity that points at an application or a job counts: tasks, scorecards, referrals.
    expect(eventJobReference({ task: { id: C, jobId: A, applicationId: B } })).toMatchObject({
      jobIds: [A],
      applicationIds: [B],
    });
    expect(eventJobReference({ referral: { jobId: A } }).jobIds).toEqual([A]);
  });

  it("ignores what is not an id, and payloads that name no job", () => {
    expect(eventJobReference({})).toEqual({
      jobIds: [],
      applicationIds: [],
      interviewIds: [],
      offerIds: [],
    });
    expect(eventJobReference({ candidate: { id: A } }).jobIds).toEqual([]);
    expect(eventJobReference({ jobId: "drop table", job: { id: 7 } }).jobIds).toEqual([]);
    expect(eventJobReference({ job: [A], application: null }).jobIds).toEqual([]);
  });

  it("does not repeat an id named twice", () => {
    expect(eventJobReference({ jobId: A, job: { id: A }, application: { jobId: A } }).jobIds).toEqual([A]);
  });
});
