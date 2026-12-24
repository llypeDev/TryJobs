import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

import { generateApiKey } from "@tryjobs/api";
import { apiKeys, db, member, tasks } from "@tryjobs/db";

import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

import { PATCH } from "./[id]/route";
import { POST } from "./route";

vi.mock("@/server/webhooks/emit", () => ({
  emitWebhookEvent: vi.fn(async () => undefined),
  webhookOptionsAfterPersist: () => ({}),
}));

describe.skipIf(!runPipelineIntegration)("PATCH /api/v1/tasks/{id}", () => {
  let fx: PipelineFixture;
  let key: string;

  function send(method: "POST" | "PATCH", body: unknown, id?: string) {
    const request = new Request(`https://example.test/api/v1/tasks${id ? `/${id}` : ""}`, {
      method,
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return id ? PATCH(request, { params: Promise.resolve({ id }) }) : POST(request);
  }

  const stored = async (id: string) => (await db.select().from(tasks).where(eq(tasks.id, id)))[0]!;

  beforeAll(async () => {
    fx = await createPipelineFixture();
    await db.insert(member).values({
      id: randomUUID(),
      organizationId: fx.workspaceId,
      userId: fx.userId,
      role: "owner",
      createdAt: new Date(),
    });
    const generated = generateApiKey({ type: "secret", environment: "test" });
    await db.insert(apiKeys).values({
      workspaceId: fx.workspaceId,
      name: "Task update",
      type: "secret",
      environment: "test",
      prefix: generated.prefix,
      last4: generated.last4,
      hashedKey: generated.hashedKey,
      scopes: ["tasks:read", "tasks:write"],
      createdById: fx.userId,
    });
    key = generated.raw;
  });
  afterAll(async () => {
    await fx?.cleanup();
  });

  it("changes only the fields it receives", async () => {
    const created = await send("POST", {
      title: "Send the contract",
      description: "Signed copy goes to the candidate.",
      priority: "urgent",
      status: "completed",
      dueDate: "2026-12-30T12:00:00.000Z",
      ownerId: fx.userId,
    });
    expect(created.status).toBe(201);
    const { data } = (await created.json()) as { data: { id: string } };
    const before = await stored(data.id);
    expect(before).toMatchObject({ status: "completed", priority: "urgent" });
    expect(before.completedAt).toBeInstanceOf(Date);

    const renamed = await send("PATCH", { title: "Send the signed contract" }, data.id);
    expect(renamed.status).toBe(200);

    expect(await stored(data.id)).toEqual({
      ...before,
      title: "Send the signed contract",
      updatedAt: expect.any(Date),
    });
  });

  it("still changes the status when it is sent", async () => {
    const created = await send("POST", { title: "Call back", ownerId: fx.userId });
    const { data } = (await created.json()) as { data: { id: string } };
    expect(await stored(data.id)).toMatchObject({ status: "pending", priority: "medium", completedAt: null });

    expect((await send("PATCH", { status: "completed" }, data.id)).status).toBe(200);
    const done = await stored(data.id);
    expect(done).toMatchObject({ status: "completed", priority: "medium" });
    expect(done.completedAt).toBeInstanceOf(Date);
  });
});
