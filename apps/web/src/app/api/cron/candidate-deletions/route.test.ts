import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  completed: vi.fn(),
  blocked: vi.fn(),
  failed: vi.fn(),
  permanentlyDelete: vi.fn(),
  finish: vi.fn(async () => undefined),
  release: vi.fn(async () => undefined),
}));

vi.mock("@/server/cron-auth", () => ({
  authorizeCron: vi.fn(async () => ({ ok: true, release: mocks.release })),
}));
vi.mock("@/server/cron-runs", () => ({ startCronRun: () => ({ finish: mocks.finish }) }));
vi.mock("@tryjobs/db", () => ({ db: {}, dsarRequests: {} }));
vi.mock("@/features/privacy/dsar-note", () => ({ dsarNote: vi.fn() }));
vi.mock("@/features/candidates/data", () => ({ permanentlyDeleteCandidate: mocks.permanentlyDelete }));
vi.mock("@/features/candidates/deletion-jobs", () => ({
  claimDueCandidateDeletionJobs: mocks.claim,
  markCandidateDeletionCompleted: mocks.completed,
  markCandidateDeletionBlocked: mocks.blocked,
  markCandidateDeletionFailed: mocks.failed,
}));

import { POST } from "./route";

const run = async () =>
  (await POST(new Request("https://example.test/api/cron", { method: "POST" }) as never)).json();

/** As many people waiting as asked for, handed out in order. */
function queue(size: number) {
  const waiting = Array.from({ length: size }, (_, index) => ({
    id: `job-${index}`, candidateId: `candidate-${index}`, workspaceId: "workspace", requestedBy: null, requestId: null,
  }));
  mocks.claim.mockImplementation(async ({ limit }: { limit: number }) => waiting.splice(0, limit));
  return waiting;
}

describe("candidate-deletions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    mocks.permanentlyDelete.mockResolvedValue({ ok: true, stats: {} });
  });

  it("deletes everyone waiting and says how it went", async () => {
    queue(3);
    mocks.permanentlyDelete
      .mockResolvedValueOnce({ ok: true, stats: { documents: 1 } })
      .mockResolvedValueOnce({ ok: false, error: "On hold", legalHold: true })
      .mockResolvedValueOnce({ ok: false, error: "Storage is down" });

    expect(await run()).toEqual({ ok: true, claimed: 3, succeeded: 1, blocked: 1, failed: 1 });
    expect(mocks.completed).toHaveBeenCalledWith("job-0", { documents: 1 }, expect.any(String));
    expect(mocks.blocked).toHaveBeenCalledWith("job-1", "On hold", expect.any(String));
    expect(mocks.failed).toHaveBeenCalledWith("job-2", "Storage is down", expect.any(String));
    expect(mocks.release).toHaveBeenCalledOnce();
  });

  it("leaves whoever it has no time for unclaimed, so the next run takes them", async () => {
    vi.useFakeTimers();
    const waiting = queue(10);
    mocks.permanentlyDelete.mockImplementation(async () => {
      vi.advanceTimersByTime(25_000);
      return { ok: true, stats: {} };
    });

    expect(await run()).toMatchObject({ claimed: 3, succeeded: 3 });
    expect(waiting).toHaveLength(7);
  });

  it("takes at most 25 people in one run", async () => {
    const waiting = queue(30);
    expect(await run()).toMatchObject({ claimed: 25, succeeded: 25 });
    expect(waiting).toHaveLength(5);
  });
});
