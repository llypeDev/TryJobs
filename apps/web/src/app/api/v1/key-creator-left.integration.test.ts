import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

import { generateApiKey, type ApiKeyType } from "@tryjobs/api";
import { apiKeys, candidates, db, jobHiringTeam, jobs, member, user } from "@tryjobs/db";

import { addMember } from "@/test-support/member-fixture";
import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: () => undefined,
}));
vi.mock("@/server/webhooks/emit", () => ({
  emitWebhookEvent: vi.fn(async () => undefined),
  webhookOptionsAfterPersist: () => ({}),
}));

import * as publicJobRoute from "../public/v1/jobs/[slug]/route";
import * as publicJobsRoute from "../public/v1/jobs/route";
import * as applicationsRoute from "./applications/route";
import * as jobsRoute from "./jobs/route";

describe.skipIf(!runPipelineIntegration)("API keys of someone who left (database)", () => {
  let fx: PipelineFixture;
  let jobSlug: string;
  let confidentialJobId: string;

  beforeAll(async () => {
    fx = await createPipelineFixture();
    confidentialJobId = (await fx.addJob()).jobId;
    await db.update(jobs).set({ confidential: true }).where(eq(jobs.id, confidentialJobId));
    [{ slug: jobSlug }] = await db.select({ slug: jobs.slug }).from(jobs).where(eq(jobs.id, fx.jobId));
  });
  afterAll(() => fx?.cleanup());

  async function addKey(type: ApiKeyType, createdById: string): Promise<string> {
    const generated = generateApiKey({ type });
    await db.insert(apiKeys).values({
      workspaceId: fx.workspaceId,
      name: type,
      type,
      prefix: generated.prefix,
      last4: generated.last4,
      hashedKey: generated.hashedKey,
      scopes: ["jobs:read", "applications:write"],
      createdById,
    });
    return generated.raw;
  }

  const request = (key: string, path: string, body?: unknown) =>
    new Request(`https://ats.example.test${path}`, {
      method: body ? "POST" : "GET",
      headers: { "x-api-key": key, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });

  /** The jobs widget of a site, the page of one job, and the REST API. */
  async function readsJobs(key: string): Promise<number[]> {
    const responses = [
      await publicJobsRoute.GET(request(key, "/api/public/v1/jobs")),
      await publicJobRoute.GET(request(key, `/api/public/v1/jobs/${jobSlug}`), {
        params: Promise.resolve({ slug: jobSlug }),
      }),
      await jobsRoute.GET(request(key, "/api/v1/jobs")),
    ];
    return responses.map((response) => response.status);
  }

  /** Adds someone who is already in TryJobs to a job. */
  async function addToJob(key: string, jobId: string): Promise<number> {
    const [candidate] = await db
      .insert(candidates)
      .values({
        workspaceId: fx.workspaceId,
        firstName: "Fixture",
        lastName: "Candidate",
        email: `${randomUUID()}@example.test`,
      })
      .returning({ id: candidates.id });
    const body = { jobId, candidateId: candidate!.id };
    return (await applicationsRoute.POST(request(key, "/api/v1/applications", body))).status;
  }

  it.each([
    [
      "was suspended",
      (userId: string) => db.update(member).set({ status: "inactive" }).where(eq(member.userId, userId)),
    ],
    ["was removed from the workspace", (userId: string) => db.delete(member).where(eq(member.userId, userId))],
    ["had their account deleted", (userId: string) => db.delete(user).where(eq(user.id, userId))],
  ])("a public key keeps working when whoever created it %s, and a secret one stops", async (_name, leave) => {
    const creator = await addMember(fx.workspaceId, "owner", "creator");
    // Nobody takes them off the hiring teams when they leave.
    await db.insert(jobHiringTeam).values({
      workspaceId: fx.workspaceId,
      jobId: confidentialJobId,
      userId: creator,
      role: "recruiter",
    });
    const publicKey = await addKey("publishable", creator);
    const secretKey = await addKey("secret", creator);
    expect(await readsJobs(publicKey)).toEqual([200, 200, 200]);
    expect(await readsJobs(secretKey)).toEqual([200, 200, 200]);
    expect(await addToJob(publicKey, confidentialJobId)).toBe(201);

    await leave(creator);

    expect(await readsJobs(publicKey)).toEqual([200, 200, 200]);
    expect(await addToJob(publicKey, fx.jobId)).toBe(201);
    // Nobody is behind the key any more to open a confidential job.
    expect(await addToJob(publicKey, confidentialJobId)).toBe(404);

    expect(await readsJobs(secretKey)).toEqual([401, 401, 401]);
    expect(await addToJob(secretKey, fx.jobId)).toBe(401);
    await db.delete(user).where(eq(user.id, creator));
  });
});
