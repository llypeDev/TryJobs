import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  finish: vi.fn(async () => undefined),
  release: vi.fn(async () => undefined),
  deleteExpiredIdempotencyKeys: vi.fn(async () => 4),
  purgeOldWebhookDeliveries: vi.fn(async () => 7),
  repairExhaustedDeliveries: vi.fn(async () => 2),
  purgeOldSlackDeliveries: vi.fn(async () => 1),
}));

vi.mock("@/server/cron-auth", () => ({
  authorizeCron: vi.fn(async () => ({ ok: true, release: mocks.release })),
}));
vi.mock("@/server/cron-runs", () => ({
  startCronRun: () => ({ finish: mocks.finish }),
}));
vi.mock("@tryjobs/db", () => ({ db: { execute: vi.fn(async () => []) } }));
vi.mock("@/server/events/outbox", () => ({ pruneDomainEventOutbox: vi.fn(async () => 0) }));
vi.mock("@/lib/esign/maintenance", () => ({ purgeExpiredSignatureDataGlobally: vi.fn(async () => 0) }));
vi.mock("@/features/candidates/retention", () => ({
  anonymizeCandidateForRetention: vi.fn(),
  findDueCandidatesForRetention: vi.fn(async () => []),
}));
vi.mock("@/server/api/idempotency", () => ({
  deleteExpiredIdempotencyKeys: mocks.deleteExpiredIdempotencyKeys,
}));
vi.mock("@/server/webhooks/dispatch", () => ({
  dispatchDueWebhooks: vi.fn(async () => ({ processed: 0, success: 0, failed: 0 })),
}));
vi.mock("@/server/webhooks/maintenance", () => ({
  purgeOldWebhookDeliveries: mocks.purgeOldWebhookDeliveries,
  repairExhaustedDeliveries: mocks.repairExhaustedDeliveries,
}));
vi.mock("@/server/notify/slack", () => ({
  dispatchDueSlack: vi.fn(async () => ({ processed: 0 })),
  purgeOldSlackDeliveries: mocks.purgeOldSlackDeliveries,
}));

import { POST as retentionEnforcement } from "./retention-enforcement/route";
import { POST as webhooksDispatch } from "./webhooks/dispatch/route";

const request = () => new Request("https://example.test/api/cron", { method: "POST" }) as never;

// Stored API responses had a cleanup nobody called, so they were kept forever.
describe("scheduled cleanup of integration data", () => {
  beforeEach(() => vi.clearAllMocks());

  it("retention-enforcement deletes expired API responses", async () => {
    const response = await retentionEnforcement(request());

    expect(mocks.deleteExpiredIdempotencyKeys).toHaveBeenCalledOnce();
    expect(await response.json()).toMatchObject({ ok: true, idempotencyKeysPruned: 4 });
    expect(mocks.release).toHaveBeenCalledOnce();
  });

  it("webhooks-dispatch deletes old webhook and Slack deliveries and repairs old statuses", async () => {
    const response = await webhooksDispatch(request());

    expect(mocks.purgeOldWebhookDeliveries).toHaveBeenCalledOnce();
    expect(mocks.repairExhaustedDeliveries).toHaveBeenCalledOnce();
    expect(await response.json()).toMatchObject({
      ok: true,
      webhookDeliveriesPurged: 7,
      slackDeliveriesPurged: 1,
    });
    expect(mocks.release).toHaveBeenCalledOnce();
  });
});
