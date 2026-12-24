import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { apiIdempotencyKeys, apiKeys, db } from "@tryjobs/db";

import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

import { deleteExpiredIdempotencyKeys } from "./idempotency";

describe.skipIf(!runPipelineIntegration)("expired idempotency keys", () => {
  let fx: PipelineFixture;
  let apiKeyId: string;

  async function store(expiresAt: Date) {
    const [row] = await db
      .insert(apiIdempotencyKeys)
      .values({
        workspaceId: fx.workspaceId,
        apiKeyId,
        method: "POST",
        path: "/api/v1/candidates",
        idempotencyKey: randomUUID(),
        requestHash: "x",
        status: "completed",
        responseStatus: 201,
        responseBody: { data: { email: "person@example.test" } },
        expiresAt,
      })
      .returning({ id: apiIdempotencyKeys.id });
    return row!.id;
  }

  const exists = async (id: string) =>
    (await db.select().from(apiIdempotencyKeys).where(eq(apiIdempotencyKeys.id, id))).length === 1;

  beforeAll(async () => {
    fx = await createPipelineFixture();
    const [key] = await db
      .insert(apiKeys)
      .values({
        workspaceId: fx.workspaceId,
        name: "Expired responses",
        type: "secret",
        environment: "test",
        prefix: "tryjobs_sk_test_",
        last4: "idem",
        hashedKey: randomUUID(),
        scopes: ["candidates:write"],
        createdById: fx.userId,
      })
      .returning({ id: apiKeys.id });
    apiKeyId = key!.id;
  });
  afterAll(async () => {
    await fx?.cleanup();
  });

  it("deletes stored responses past their replay window and keeps the others", async () => {
    const expired = await store(new Date(Date.now() - 60_000));
    const live = await store(new Date(Date.now() + 60 * 60_000));

    expect(await deleteExpiredIdempotencyKeys()).toBeGreaterThanOrEqual(1);

    expect(await exists(expired)).toBe(false);
    expect(await exists(live)).toBe(true);
  });

  it("works in batches", async () => {
    for (let i = 0; i < 3; i += 1) await store(new Date(Date.now() - 60_000));

    expect(await deleteExpiredIdempotencyKeys(new Date(), 2)).toBe(2);
    expect(await deleteExpiredIdempotencyKeys(new Date(), 2)).toBeGreaterThanOrEqual(1);
  });
});
