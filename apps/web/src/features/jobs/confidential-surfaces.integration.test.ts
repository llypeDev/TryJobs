import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";

import {
  activityEvents,
  auditLogs,
  customRoles,
  db,
  jobs,
  mailThreads,
  member,
  tasks,
} from "@tryjobs/db";

import type { Permission } from "@/features/workspaces/permissions";
import {
  createAuthorizationFixture,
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
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import { listActivityEventsForApi } from "@/features/activity/service";
import { getCandidateProfile } from "@/features/candidates/data";
import { visibleAssociationTargets } from "@/features/documents/association-scope";
import { listDashboardJobs } from "@/features/jobs/data";
import { mailThreadScopeSql } from "@/features/mailbox/data";
import { taskScopeSql } from "@/features/search/scope";
import { resolveSearchActor } from "@/features/search/workspace-search";
import { getWorkspaceAuditLogs } from "@/features/security/data";
import {
  requireApplicationPermission,
  requireCandidatePermission,
} from "@/features/workspaces/permissions-server";
import { resolveJobReference } from "@/lib/ai/agent/job-resolution";

/**
 * A member with access to every job is the one a forgotten filter would leak
 * to: most reads used to skip the scope for them. Job A is confidential, and
 * each surface is asked twice, without `confidential_jobs:view` and with it.
 */
describe.skipIf(!runPipelineIntegration)("confidential jobs across the app (database)", () => {
  let fx: AuthorizationFixture;
  const roles = { without: "", withIt: "" };
  let taskOnA = "";
  let taskFree = "";
  let threadOnA = "";
  let threadFree = "";

  const as = (role: keyof typeof roles) => {
    ctx.workspaceId = fx.workspaceId;
    ctx.userId = fx.users.full;
    ctx.roleKey = roles[role];
  };
  const both = async <T>(read: () => Promise<T>): Promise<[T, T]> => {
    as("without");
    const without = await read();
    as("withIt");
    return [without, await read()];
  };

  beforeAll(async () => {
    fx = await createAuthorizationFixture();
    const permissions: Permission[] = ["jobs:view", "candidates:view", "tasks:read", "members:read"];
    roles.without = `every-${randomUUID().slice(0, 8)}`;
    roles.withIt = `cleared-${randomUUID().slice(0, 8)}`;
    const scope = { jobAccess: "all" as const, departments: [], regions: [] };
    await db.insert(customRoles).values([
      { workspaceId: fx.workspaceId, key: roles.without, name: roles.without, permissions, scope },
      {
        workspaceId: fx.workspaceId,
        key: roles.withIt,
        name: roles.withIt,
        permissions: [...permissions, "confidential_jobs:view"],
        scope,
      },
    ]);
    await db.insert(member).values({
      id: `member-${randomUUID()}`,
      organizationId: fx.workspaceId,
      userId: fx.users.full,
      role: roles.without,
      createdAt: new Date(),
    });
    await db
      .update(jobs)
      .set({ confidential: true, title: "Quiet Replacement" })
      .where(eq(jobs.id, fx.jobA));

    const owner = { workspaceId: fx.workspaceId, ownerId: fx.users.plain, createdById: fx.users.plain };
    [taskOnA, taskFree] = (
      await db
        .insert(tasks)
        .values([
          { ...owner, title: "On A", applicationId: fx.applicationAB.onA },
          { ...owner, title: "Free" },
        ])
        .returning({ id: tasks.id })
    ).map((row) => row.id) as [string, string];
    [threadOnA, threadFree] = (
      await db
        .insert(mailThreads)
        .values([
          {
            workspaceId: fx.workspaceId,
            subject: "About A",
            source: "provider",
            normalizedSubject: "about a",
            participantEmail: "shared@example.test",
            candidateId: fx.candidateAB,
            applicationId: fx.applicationAB.onA,
          },
          {
            workspaceId: fx.workspaceId,
            subject: "Unlinked",
            source: "provider",
            normalizedSubject: "unlinked",
            participantEmail: "unknown@example.test",
          },
        ])
        .returning({ id: mailThreads.id })
    ).map((row) => row.id) as [string, string];
    await db.insert(auditLogs).values([
      { workspaceId: fx.workspaceId, action: "t.job", resourceType: "job", resourceId: fx.jobA, metadata: { title: "Quiet Replacement" } },
      { workspaceId: fx.workspaceId, action: "t.app", resourceType: "application", resourceId: fx.applicationAB.onA },
      { workspaceId: fx.workspaceId, action: "t.meta", resourceType: "member", resourceId: "not-a-uuid", metadata: { jobId: fx.jobA } },
      { workspaceId: fx.workspaceId, action: "t.other", resourceType: "job", resourceId: fx.jobB },
      { workspaceId: fx.workspaceId, action: "t.plain", resourceType: "settings", resourceId: null },
    ]);
    await db.insert(activityEvents).values([
      { workspaceId: fx.workspaceId, entityType: "job", entityId: fx.jobA, type: "t.job" },
      { workspaceId: fx.workspaceId, entityType: "candidate", entityId: fx.candidateAB, type: "t.meta", metadata: { jobId: fx.jobA } },
      { workspaceId: fx.workspaceId, entityType: "job", entityId: fx.jobB, type: "t.other" },
    ]);
  });

  afterAll(async () => {
    if (!fx) return;
    await db.delete(auditLogs).where(eq(auditLogs.workspaceId, fx.workspaceId));
    await db.delete(member).where(eq(member.organizationId, fx.workspaceId));
    await fx.cleanup();
  });

  it("job list and the assistant's job search", async () => {
    const [without, withIt] = await both(async () => (await listDashboardJobs()).map((job) => job.id));
    expect(without).not.toContain(fx.jobA);
    expect(without).toContain(fx.jobB);
    expect(withIt).toContain(fx.jobA);
    const [hidden, found] = await both(async () => (await resolveJobReference("Quiet Replacement")).status);
    expect(hidden).toBe("not_found");
    expect(found).not.toBe("not_found");
  });

  it("candidates: gone when only the job shows them, trimmed when another does", async () => {
    const [onlyA, onlyAOpen] = await both(() => getCandidateProfile(fx.candidateA));
    expect(onlyA).toBeNull();
    expect(onlyAOpen).not.toBeNull();
    const [shared, sharedOpen] = await both(() => getCandidateProfile(fx.candidateAB));
    expect(shared?.applications.map((row) => row.jobId)).toEqual([fx.jobB]);
    expect(sharedOpen?.applications).toHaveLength(2);
    expect(JSON.stringify(shared)).not.toContain("Quiet Replacement");
    expect(JSON.stringify(shared)).not.toContain(fx.jobA);

    as("without");
    await expect(requireCandidatePermission("candidates:view", fx.candidateA)).rejects.toThrow();
    await expect(requireCandidatePermission("candidates:view", fx.candidateAB)).resolves.toBeTruthy();
    await expect(
      requireApplicationPermission("candidates:view", fx.applicationAB.onA),
    ).rejects.toThrow();
  });

  it("tasks, mail and document links", async () => {
    const [taskIds, taskIdsOpen] = await both(async () =>
      (
        await db
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(eq(tasks.workspaceId, fx.workspaceId), taskScopeSql(await resolveSearchActor())))
      ).map((row) => row.id),
    );
    expect(taskIds).toEqual([taskFree]);
    expect(taskIdsOpen.sort()).toEqual([taskOnA, taskFree].sort());

    const [threads, threadsOpen] = await both(async () =>
      (
        await db
          .select({ id: mailThreads.id })
          .from(mailThreads)
          .where(
            and(
              eq(mailThreads.workspaceId, fx.workspaceId),
              mailThreadScopeSql(await resolveSearchActor()),
            ),
          )
      ).map((row) => row.id),
    );
    expect(threads).toEqual([threadFree]);
    expect(threadsOpen.sort()).toEqual([threadOnA, threadFree].sort());

    const targets = [
      { targetType: "job" as const, targetId: fx.jobA },
      { targetType: "job" as const, targetId: fx.jobB },
      { targetType: "application" as const, targetId: fx.applicationAB.onA },
      { targetType: "candidate" as const, targetId: fx.candidateA },
      { targetType: "candidate" as const, targetId: fx.candidateAB },
    ];
    const [visible, visibleOpen] = await both(async () =>
      visibleAssociationTargets(await resolveSearchActor(), targets),
    );
    expect(visible).toEqual(new Set([`job:${fx.jobB}`, `candidate:${fx.candidateAB}`]));
    expect(visibleOpen.size).toBe(targets.length);
  });

  it("audit log and activity feed", async () => {
    const [entries, entriesOpen] = await both(async () =>
      (await getWorkspaceAuditLogs(fx.workspaceId, await resolveSearchActor(), { action: "t." })).map(
        (row) => row.action,
      ),
    );
    expect(entries.sort()).toEqual(["t.other", "t.plain"]);
    expect(entriesOpen).toHaveLength(5);
    const [events, eventsOpen] = await both(async () =>
      (
        await listActivityEventsForApi({
          workspaceId: fx.workspaceId,
          viewer: await resolveSearchActor(),
          cursor: null,
          limit: 50,
        })
      ).map((row) => row.type),
    );
    expect(events).toEqual(["t.other"]);
    expect(eventsOpen).toHaveLength(3);
  });
});
