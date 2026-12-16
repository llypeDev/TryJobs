import { config as loadEnv } from "dotenv";
import { describe, expect, it, vi } from "vitest";

const liveState = vi.hoisted(() => ({
  workspaceId: "",
}));

// `server-only` is provided by Next.js at runtime, but is intentionally
// virtual in this Vitest integration test.
// @ts-expect-error Vitest's type declaration omits the virtual-module option.
vi.mock("server-only", () => ({}), { virtual: true });
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/workspaces/permissions-server", () => ({
  requirePermission: vi.fn(async () => ({
    organization: { id: liveState.workspaceId },
    user: { id: "live-gcal-smoke" },
  })),
}));

const live = process.env.LIVE_GCAL_CONNECTION_SMOKE === "1";

describe.skipIf(!live)("live Google Calendar connection smoke test", () => {
  it("checks the stored OAuth connection through the real Settings action", async ({ skip }) => {
    loadEnv({
      path: `${process.cwd()}/../../.env.local`,
      quiet: true,
    });

    const [{ db, workspaceSettings }, { desc, isNotNull }] = await Promise.all([
      import("@tryjobs/db"),
      import("drizzle-orm"),
    ]);
    const { testGCalConnectionAction } = await import(
      "@/features/workspaces/gcal-settings-actions"
    );
    const { getWorkspaceGCalStatus } = await import("@/lib/gcal/config");

    const [workspace] = await db
      .select({
        id: workspaceSettings.organizationId,
        enabled: workspaceSettings.gcalEnabled,
        hasRefreshToken: isNotNull(workspaceSettings.gcalRefreshTokenCiphertext),
      })
      .from(workspaceSettings)
      .orderBy(
        desc(workspaceSettings.gcalEnabled),
        desc(isNotNull(workspaceSettings.gcalRefreshTokenCiphertext)),
      )
      .limit(1);
    expect(workspace?.id).toBeTruthy();
    liveState.workspaceId = workspace!.id;

    const result = await testGCalConnectionAction();
    if (result.ok) {
      expect(result).toEqual({ ok: true });
      return;
    }

    expect(result.error).toMatch(/not connected|reconnect/i);
    const after = await getWorkspaceGCalStatus(liveState.workspaceId);
    expect(after).toMatchObject({
      enabled: workspace!.enabled,
      hasRefreshToken: workspace!.enabled ? false : workspace!.hasRefreshToken,
    });
    if (!workspace!.enabled || !workspace!.hasRefreshToken) {
      skip("Google Calendar is disconnected. No OAuth request was made.");
    }
    // A revoked grant can be cleaned up correctly without a successful connection.
    throw new Error(result.error);
  }, 60_000);
});
