import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { applications, candidates, db } from "@tryjobs/db";

import {
  createAuthorizationFixture,
  type ActorKey,
  type AuthorizationFixture,
} from "@/test-support/authorization-fixture";
import { runPipelineIntegration } from "@/test-support/pipeline-fixture";

const ctx = vi.hoisted(() => ({ workspaceId: "", userId: "", roleKey: "" }));

vi.mock("@/features/workspaces/context", () => ({
  getWorkspaceContext: vi.fn(async () => ({
    organization: { id: ctx.workspaceId, name: "Auth", slug: "auth" },
    user: { id: ctx.userId, email: "auth@example.test", name: "Auth User", image: null },
    membership: { id: "member", role: ctx.roleKey },
    role: ctx.roleKey,
    roleKey: ctx.roleKey,
    session: {},
  })),
  getWorkspaceContextOrNull: vi.fn(async () => null),
}));

import { RECEIVED_WINDOW_DAYS } from "./catalog";
import { getReceivedApplications, OTHER_JOB_SITES } from "./received";

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

/** What each integration brought, against a real Postgres. */
describe.skipIf(!runPipelineIntegration)("applications received through each integration (database)", () => {
  let fx: AuthorizationFixture;

  const as = (actor: ActorKey) => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.users[actor];
    ctx.roleKey = fx.roleKeys[actor];
  };

  async function add(
    source: string | null,
    link: Record<string, string> | null,
    extra: { onB?: boolean; appliedAt?: Date; channel?: string; trashed?: boolean } = {},
  ) {
    const [candidate] = await db
      .insert(candidates)
      .values({
        workspaceId: fx.workspaceId,
        firstName: "Synthetic",
        lastName: "Person",
        email: `received-${randomUUID()}@example.test`,
        deletedAt: extra.trashed ? new Date() : null,
      })
      .returning({ id: candidates.id });
    await db.insert(applications).values({
      workspaceId: fx.workspaceId,
      candidateId: candidate!.id,
      jobId: extra.onB ? fx.jobB : fx.jobA,
      currentStageId: (extra.onB ? fx.stagesB : fx.stagesA).applied!.id,
      source,
      appliedAt: extra.appliedAt ?? daysAgo(1),
      snapshot: { channel: extra.channel ?? "public_form", attribution: link },
    });
  }

  beforeAll(async () => {
    fx = await createAuthorizationFixture();
    const feed = (sourceParam: string) => ({ sourceParam, medium: "job_feed" });
    await add("jooble", feed("jooble"), { appliedAt: daysAgo(3) });
    await add("jooble", feed("jooble"), { appliedAt: daysAgo(2), onB: true });
    // The same site by another way: a tagged link someone wrote, and the site's own page.
    await add("jooble", { sourceParam: "jooble" });
    await add("jooble", { referrerHost: "jooble.org" });
    await add("infojobs", { sourceParam: "infojobs", medium: "job_post" });
    await add("indeed", null, { channel: "job_board" });
    await add("google", { sourceParam: "google_jobs_apply", medium: "organic", campaign: "google_jobs_apply" });
    // Google Search is not Google for Jobs.
    await add("google", { referrerHost: "google.com" });
    // Sites that read the generic feed.
    await add("my_job_site", feed("my_job_site"));
    await add("public_form", { medium: "job_feed" });
    // Not from an integration, too old, or in the trash.
    await add("public_form", null);
    await add("whatsapp", { sourceParam: "whatsapp" });
    await add("jooble", feed("jooble"), { appliedAt: daysAgo(RECEIVED_WINDOW_DAYS + 1) });
    await add("jooble", feed("jooble"), { trashed: true });
  });
  afterAll(async () => {
    await fx?.cleanup();
  });

  const counts = async (board?: Parameters<typeof getReceivedApplications>[0]) =>
    Object.fromEntries(
      [...((await getReceivedApplications(board)) ?? [])].map(([slug, { integration, other }]) => [slug, [integration, other]]),
    );

  it("separates what came through each integration from other links to the same site", async () => {
    as("full");
    expect(await counts()).toEqual({
      jooble: [2, 2],
      infojobs: [1, 0],
      indeed: [1, 0],
      google: [1, 1],
      [OTHER_JOB_SITES]: [2, 0],
    });
    const jooble = (await getReceivedApplications())!.get("jooble")!;
    expect(Math.round((Date.now() - jooble.lastAt!.getTime()) / DAY)).toBe(2);
  });

  it("answers for one site with the same numbers", async () => {
    as("full");
    expect(await counts("jooble")).toEqual({ jooble: [2, 2] });
    expect(await counts("catho")).toEqual({});
  });

  it("counts only jobs in the person's scope", async () => {
    as("scoped");
    expect((await counts()).jooble).toEqual([1, 2]);
  });

  it("answers nothing to someone who may not see candidates", async () => {
    as("none");
    expect(await getReceivedApplications()).toBeNull();
  });

  it("keeps workspaces apart", async () => {
    as("full");
    ctx.workspaceId = fx.otherWorkspaceCandidate.workspaceId;
    ctx.roleKey = "owner";
    expect(await counts()).toEqual({});
  });
});
