import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  finish: vi.fn(async () => undefined),
  release: vi.fn(async () => undefined),
  deleteExpiredIdempotencyKeys: vi.fn(async () => 4),
  purgeOldWebhookDeliveries: vi.fn(async () => 7),
  repairExhaustedDeliveries: vi.fn(async () => 2),
  purgeOldSlackDeliveries: vi.fn(async () => 1),
  anonymize: vi.fn(async () => "anonymized"),
  finishAnonymization: vi.fn(async () => "anonymized"),
  findDue: vi.fn(async (): Promise<unknown[]> => []),
  findUnfinished: vi.fn(async (): Promise<unknown[]> => []),
  purgeOrphanDocuments: vi.fn(async () => 0),
  purgeOrphanSignatureRequests: vi.fn(async () => 0),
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
  anonymizeCandidateForRetention: mocks.anonymize,
  findDueCandidatesForRetention: mocks.findDue,
  findUnfinishedAnonymizations: mocks.findUnfinished,
  finishAnonymization: mocks.finishAnonymization,
}));
vi.mock("@/features/candidates/orphan-records", () => ({
  purgeOrphanDocuments: mocks.purgeOrphanDocuments,
  purgeOrphanSignatureRequests: mocks.purgeOrphanSignatureRequests,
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

describe("retention-enforcement and the people it anonymizes", () => {
  const people = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, index) => ({ id: `${prefix}-${index}`, workspaceId: "workspace", thresholdMonths: 12 }));

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    mocks.anonymize.mockResolvedValue("anonymized");
    mocks.finishAnonymization.mockResolvedValue("anonymized");
  });

  it("anonymizes who is due, finishes who an earlier version left half done and removes what belongs to nobody", async () => {
    mocks.findDue.mockResolvedValueOnce(people("due", 3));
    mocks.findUnfinished.mockResolvedValueOnce(people("old", 2));
    mocks.anonymize.mockResolvedValueOnce("skipped_legal_hold").mockResolvedValueOnce("failed");
    mocks.purgeOrphanDocuments.mockResolvedValueOnce(4);
    mocks.purgeOrphanSignatureRequests.mockResolvedValueOnce(5);

    const response = await retentionEnforcement(request());

    expect(await response.json()).toMatchObject({
      ok: true, due: 3, anonymized: 1, skipped: 1, failed: 1, unfinished: 2, finished: 2,
      orphanDocumentsPurged: 4, orphanSignatureRequestsPurged: 5,
    });
    expect(mocks.anonymize).toHaveBeenCalledWith("due-0", "workspace", 12);
    expect(mocks.finishAnonymization).toHaveBeenCalledWith("old-0", "workspace");
  });

  it("stops starting new people after 30 seconds and still does the rest of its work", async () => {
    vi.useFakeTimers();
    mocks.findDue.mockResolvedValueOnce(people("due", 25));
    mocks.findUnfinished.mockResolvedValueOnce(people("old", 25));
    mocks.anonymize.mockImplementation(async () => {
      vi.advanceTimersByTime(11_000);
      return "anonymized";
    });

    const response = await retentionEnforcement(request());

    expect(await response.json()).toMatchObject({ due: 25, anonymized: 3, unfinished: 25, finished: 0 });
    expect(mocks.purgeOrphanDocuments).toHaveBeenCalledOnce();
    expect(mocks.release).toHaveBeenCalledOnce();
  });
});
