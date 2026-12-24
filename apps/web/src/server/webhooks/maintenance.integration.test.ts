import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

import {
  db,
  webhookDeliveries,
  webhookDeliveryAttempts,
  webhookEndpoints,
} from "@tryjobs/db";

import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

import { purgeOldWebhookDeliveries, repairExhaustedDeliveries } from "./maintenance";

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60_000);

describe.skipIf(!runPipelineIntegration)("webhook delivery maintenance", () => {
  let fx: PipelineFixture;
  let endpointId: string;
  let pausedEndpointId: string;

  async function addDelivery(status: string, createdAt: Date, target = endpointId) {
    const [row] = await db
      .insert(webhookDeliveries)
      .values({
        workspaceId: fx.workspaceId,
        endpointId: target,
        event: "candidate.updated",
        payload: { data: { candidate: { email: "person@example.test" } } },
        status,
        createdAt,
      })
      .returning({ id: webhookDeliveries.id });
    return row!.id;
  }

  const statusOf = async (id: string) =>
    (
      await db
        .select({ status: webhookDeliveries.status })
        .from(webhookDeliveries)
        .where(eq(webhookDeliveries.id, id))
    )[0]?.status;

  beforeAll(async () => {
    fx = await createPipelineFixture();
    const endpoint = {
      workspaceId: fx.workspaceId,
      url: "https://hooks.example.test/tryjobs",
      secretCiphertext: "x",
      secretIv: "x",
      secretTag: "x",
      events: ["candidate.updated"],
    };
    const rows = await db
      .insert(webhookEndpoints)
      .values([endpoint, { ...endpoint, enabled: false }])
      .returning({ id: webhookEndpoints.id });
    [endpointId, pausedEndpointId] = rows.map((row) => row.id) as [string, string];
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    await fx?.cleanup();
  });

  it("deletes deliveries older than 90 days, with their attempts", async () => {
    const old = await addDelivery("success", daysAgo(91));
    const gaveUp = await addDelivery("dead_letter", daysAgo(120));
    // Queued before its endpoint was paused: nothing will ever send it.
    const stranded = await addDelivery("pending", daysAgo(91), pausedEndpointId);
    const recent = await addDelivery("success", daysAgo(89));
    await db.insert(webhookDeliveryAttempts).values({
      workspaceId: fx.workspaceId,
      deliveryId: old,
      attempt: 1,
      status: "success",
      startedAt: daysAgo(91),
    });

    expect(await purgeOldWebhookDeliveries()).toBeGreaterThanOrEqual(3);

    expect(await statusOf(old)).toBeUndefined();
    expect(await statusOf(gaveUp)).toBeUndefined();
    expect(await statusOf(stranded)).toBeUndefined();
    expect(await statusOf(recent)).toBe("success");
    expect(
      await db.select().from(webhookDeliveryAttempts).where(eq(webhookDeliveryAttempts.deliveryId, old)),
    ).toHaveLength(0);
  });

  it("follows WEBHOOK_DELIVERY_RETENTION_DAYS and leaves a delivery being sent alone", async () => {
    vi.stubEnv("WEBHOOK_DELIVERY_RETENTION_DAYS", "365");
    const kept = await addDelivery("success", daysAgo(300));
    const sending = await addDelivery("processing", daysAgo(400));
    const old = await addDelivery("success", daysAgo(366));

    await purgeOldWebhookDeliveries();

    expect(await statusOf(kept)).toBe("success");
    expect(await statusOf(sending)).toBe("processing");
    expect(await statusOf(old)).toBeUndefined();
  });

  it("works in batches, oldest installs included", async () => {
    for (let i = 0; i < 3; i += 1) await addDelivery("success", daysAgo(800 + i));

    expect(await purgeOldWebhookDeliveries(2)).toBe(2);
    expect(await purgeOldWebhookDeliveries(2)).toBeGreaterThanOrEqual(1);
  });

  it("renames deliveries older versions stored as exhausted", async () => {
    const id = await addDelivery("exhausted", daysAgo(3));

    expect(await repairExhaustedDeliveries()).toBeGreaterThanOrEqual(1);
    expect(await statusOf(id)).toBe("dead_letter");
    expect(await repairExhaustedDeliveries()).toBe(0);
  });
});
