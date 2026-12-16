import { config as loadEnv } from "dotenv";
import { describe, expect, it, vi } from "vitest";

const liveState = vi.hoisted(() => ({
  workspaceId: "",
  userId: "",
}));

vi.mock("@/features/workspaces/context", () => ({
  getWorkspaceContext: vi.fn(async () => ({
    organization: { id: liveState.workspaceId, name: "Syntrix" },
    user: { id: liveState.userId, name: "Calendar smoke" },
    role: "owner",
  })),
}));

vi.mock("@/features/workspaces/permissions-server", () => ({
  requirePermission: vi.fn(async () => ({
    organization: { id: liveState.workspaceId },
    user: { id: liveState.userId },
  })),
}));

const live = process.env.LIVE_GCAL_EVENT_SMOKE === "1";

describe.skipIf(!live)("live Google Calendar event smoke test", () => {
  it(
    "reads or creates a real calendar event and cleans up a test event",
    async () => {
      loadEnv({ path: `${process.cwd()}/../../.env.local`, quiet: true });

      const [
        { db, workspaceSettings, member, user, candidates, applications, interviews },
        { and, asc, eq },
      ] = await Promise.all([import("@tryjobs/db"), import("drizzle-orm")]);
      const { getWorkspaceGCalConfig } = await import("@/lib/gcal/config");
      const { getEvent } = await import("@/lib/gcal/client");
      const { syncInterviewToGCal, cancelInterviewGCalEvent } = await import(
        "@/lib/gcal/sync",
      );

      const candidateEmail = process.env.LIVE_SMOKE_CANDIDATE_EMAIL;
      expect(candidateEmail).toBeTruthy();

      const [workspace] = await db
        .select({ id: workspaceSettings.organizationId })
        .from(workspaceSettings)
        .where(eq(workspaceSettings.gcalEnabled, true))
        .limit(1);
      expect(workspace?.id).toBeTruthy();
      liveState.workspaceId = workspace!.id;

      const [workspaceMember] = await db
        .select({ id: member.userId })
        .from(member)
        .innerJoin(user, eq(user.id, member.userId))
        .where(eq(member.organizationId, liveState.workspaceId))
        .limit(1);
      expect(workspaceMember?.id).toBeTruthy();
      liveState.userId = workspaceMember!.id;

      const [target] = await db
        .select({
          candidateId: candidates.id,
          candidateEmail: candidates.email,
          applicationId: interviews.applicationId,
          jobId: interviews.jobId,
          gcalEventId: interviews.gcalEventId,
          durationMins: interviews.durationMins,
        })
        .from(candidates)
        .innerJoin(
          applications,
          and(
            eq(applications.candidateId, candidates.id),
            eq(applications.workspaceId, liveState.workspaceId),
          ),
        )
        .innerJoin(
          interviews,
          and(
            eq(interviews.applicationId, applications.id),
            eq(interviews.workspaceId, liveState.workspaceId),
            eq(interviews.status, "scheduled"),
          ),
        )
        .where(eq(candidates.email, candidateEmail!))
        .orderBy(asc(interviews.scheduledAt))
        .limit(1);
      expect(target?.candidateEmail).toBe(candidateEmail);

      const config = await getWorkspaceGCalConfig(liveState.workspaceId);
      expect(config).not.toBeNull();

      if (target!.gcalEventId) {
        const event = await getEvent(
          config!.oauth2Client,
          config!.calendarId,
          target!.gcalEventId,
        );
        expect(event.id).toBe(target!.gcalEventId);
        return;
      }

      // Sync writes the event ID and Meet link to the interview. Use a fresh
      // interview so a retry cannot reuse or cancel the candidate's event.
      const start = new Date(Date.now() + 15 * 60_000);
      const durationMins = Math.min(target!.durationMins, 30);
      const [temporary] = await db
        .insert(interviews)
        .values({
          workspaceId: liveState.workspaceId,
          applicationId: target!.applicationId,
          jobId: target!.jobId,
          candidateId: target!.candidateId,
          scheduledAt: start,
          durationMins,
          title: "[TryJobs smoke] Google Calendar connection",
        })
        .returning({ id: interviews.id });
      const interviewId = temporary!.id;
      try {
        const result = await syncInterviewToGCal({
          workspaceId: liveState.workspaceId,
          interviewId,
          summary: "[TryJobs smoke] Google Calendar connection",
          description: "Temporary connection check; no attendees.",
          start,
          durationMins,
          mode: "video",
        });
        if (!result.ok) throw new Error(`Calendar sync failed: ${result.reason}`);
        try {
          const event = await getEvent(
            config!.oauth2Client,
            config!.calendarId,
            result.eventId,
          );
          expect(event.id).toBe(result.eventId);
        } finally {
          const cleaned = await cancelInterviewGCalEvent({
            workspaceId: liveState.workspaceId,
            interviewId,
            gcalEventId: result.eventId,
          });
          expect(cleaned).toBe(true);
        }
      } finally {
        await db.delete(interviews).where(eq(interviews.id, interviewId));
      }
    },
    60_000,
  );
});
