import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

import { MAX_WEBHOOK_ATTEMPTS, RETRY_BACKOFF_MS } from "./events";

const mocks = vi.hoisted(() => ({
  updates: [] as Array<Record<string, unknown>>,
  attempts: [] as Array<Record<string, unknown>>,
  safeFetchWebhook: vi.fn(),
}));

vi.mock("@tryjobs/db", () => ({
  db: {
    insert: vi.fn(() => ({
      values: vi.fn((values: Record<string, unknown>) => {
        mocks.attempts.push(values);
        return { onConflictDoNothing: vi.fn(async () => undefined) };
      }),
    })),
    update: vi.fn(() => ({
      set: vi.fn((values: Record<string, unknown>) => {
        mocks.updates.push(values);
        return { where: vi.fn(async () => undefined) };
      }),
    })),
  },
  webhookDeliveries: {},
  webhookDeliveryAttempts: {},
  webhookEndpoints: {},
}));

vi.mock("@/lib/crypto", () => ({ decryptSecret: vi.fn(() => "secret") }));
vi.mock("@/lib/ssrf", () => ({ safeFetchWebhook: mocks.safeFetchWebhook }));

import { deliverWebhook } from "./dispatch";

function delivery(attempts = 0) {
  return {
    id: "delivery-1",
    workspaceId: "workspace-1",
    attempts,
    payload: { event: "candidate.created" },
  } as Parameters<typeof deliverWebhook>[0];
}

const endpoint = {
  id: "endpoint-1",
  url: "https://example.com/webhook",
  secretCiphertext: "ciphertext",
  secretIv: "iv",
  secretTag: "tag",
} as Parameters<typeof deliverWebhook>[1];

describe("deliverWebhook", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    mocks.updates.length = 0;
    mocks.attempts.length = 0;
    mocks.safeFetchWebhook.mockClear();
    mocks.safeFetchWebhook.mockRejectedValue(new Error("network failed"));
  });

  afterEach(() => vi.useRealTimers());

  it("schedules first failed attempt one minute later", async () => {
    await expect(deliverWebhook(delivery(), endpoint)).resolves.toBe("failed");

    expect(mocks.updates[0]).toMatchObject({
      status: "failed",
      attempts: 1,
      nextRetryAt: new Date("2026-01-01T00:01:00.000Z"),
    });
  });

  it("waits every configured delay, up to 24 hours, before giving up", async () => {
    for (const [index, delay] of RETRY_BACKOFF_MS.entries()) {
      mocks.updates.length = 0;
      await expect(deliverWebhook(delivery(index), endpoint)).resolves.toBe("failed");
      expect(mocks.updates[0]).toMatchObject({
        status: "failed",
        attempts: index + 1,
        nextRetryAt: new Date(Date.now() + delay),
      });
    }
    expect(RETRY_BACKOFF_MS.at(-1)).toBe(24 * 60 * 60_000);
    // The first send plus one retry per delay.
    expect(MAX_WEBHOOK_ATTEMPTS).toBe(RETRY_BACKOFF_MS.length + 1);
  });

  it("gives up as a dead letter, the status the screen, the API filter and the metrics count", async () => {
    await expect(
      deliverWebhook(delivery(MAX_WEBHOOK_ATTEMPTS - 1), endpoint),
    ).resolves.toBe("dead_letter");

    expect(mocks.updates[0]).toMatchObject({
      status: "dead_letter",
      attempts: MAX_WEBHOOK_ATTEMPTS,
      nextRetryAt: null,
      deadLetteredAt: new Date(),
    });
    expect(mocks.attempts[0]).toMatchObject({ status: "dead_letter" });
  });

  it("sends stable event metadata headers when the envelope is enriched", async () => {
    mocks.safeFetchWebhook.mockResolvedValue(new Response("ok", { status: 202 }));

    await expect(deliverWebhook({
      ...delivery(),
      payload: {
        event: "candidate.created",
        eventId: "event-1",
        eventVersion: 1,
        schemaVersion: 1,
      },
    }, endpoint)).resolves.toBe("success");

    const [, request] = mocks.safeFetchWebhook.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(request.headers);
    expect(headers.get("X-TryJobs-Event-Id")).toBe("event-1");
    expect(headers.get("X-TryJobs-Event-Version")).toBe("1");
    expect(headers.get("X-TryJobs-Schema-Version")).toBe("1");
    expect(headers.get("X-TryJobs-Workspace")).toBe("workspace-1");
  });
});
