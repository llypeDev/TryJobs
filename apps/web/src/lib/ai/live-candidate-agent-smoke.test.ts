import { config as loadEnv } from "dotenv";
import { describe, expect, it, vi } from "vitest";

import { AGENT_WRITE_TOOLS } from "@/lib/ai/agent/write-tool-names";

const liveState = vi.hoisted(() => ({
  workspaceId: "",
  userId: "",
  userName: "AI smoke test",
  userEmail: "",
}));

vi.mock("@/features/workspaces/context", () => ({
  getWorkspaceContext: vi.fn(async () => ({
    organization: { id: liveState.workspaceId, name: "Syntrix" },
    user: { id: liveState.userId, name: liveState.userName, email: liveState.userEmail },
    role: "owner",
    roleKey: "owner",
  })),
  getWorkspaceContextOrNull: vi.fn(async () => ({
    organization: { id: liveState.workspaceId, name: "Syntrix" },
    user: { id: liveState.userId, name: liveState.userName, email: liveState.userEmail },
    role: "owner",
    roleKey: "owner",
  })),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const live = process.env.LIVE_CANDIDATE_AGENT_SMOKE === "1";

describe.skipIf(!live)("live TryJobs AI candidate agent smoke test", () => {
  it(
    "resolves the configured candidate by email and chains real candidate workflows",
    async () => {
      loadEnv({
        path: `${process.cwd()}/../../.env.local`,
        quiet: true,
      });

      const [
        { db, workspaceSettings, member, user, candidates, applications, jobs, jobStages },
        { eq, and },
        { getWorkspaceAiConfig },
        { buildTryJobsTools },
        { buildTryJobsSystemPrompt },
        { searchWorkspace },
        { resolveCandidateReference },
        { resolveCandidateApplication },
        { getModel },
        { toolsForProvider },
        { generateText, isStepCount },
      ] = await Promise.all([
        import("@tryjobs/db"),
        import("drizzle-orm"),
        import("@/lib/ai/config"),
        import("@/lib/ai/agent"),
        import("@/lib/ai/agent/system-prompt"),
        import("@/features/search/data"),
        import("@/lib/ai/agent/candidate-resolution"),
        import("@/lib/ai/agent/application-resolution"),
        import("@/lib/ai/registry"),
        import("@/lib/ai/provider-tools"),
        import("ai"),
      ]);

      const [workspace] = await db
        .select({ id: workspaceSettings.organizationId })
        .from(workspaceSettings)
        .where(eq(workspaceSettings.aiEnabled, true))
        .limit(1);
      expect(workspace?.id).toBeTruthy();
      liveState.workspaceId = workspace!.id;

      const [workspaceMember] = await db
        .select({ id: member.userId, name: user.name, email: user.email })
        .from(member)
        .innerJoin(user, eq(user.id, member.userId))
        .where(
          and(
            eq(member.organizationId, liveState.workspaceId),
            eq(member.role, "owner"),
          ),
        )
        .limit(1);
      expect(workspaceMember?.id).toBeTruthy();
      liveState.userId = workspaceMember!.id;
      liveState.userName = workspaceMember!.name ?? "AI smoke test";
      liveState.userEmail = workspaceMember!.email;

      const candidateEmail = process.env.LIVE_SMOKE_CANDIDATE_EMAIL;
      const candidateName = process.env.LIVE_SMOKE_CANDIDATE_NAME;
      expect(candidateEmail).toBeTruthy();
      expect(candidateName).toBeTruthy();
      const candidateNameParts = candidateName!.trim().split(/\s+/);
      const candidateFirstName = candidateNameParts[0]!;
      const candidateLastInitial =
        (candidateNameParts[candidateNameParts.length - 1] ?? "").charAt(0);
      const candidateShortName = `${candidateFirstName} ${candidateLastInitial}`;

      const [target] = await db
        .select({
          id: candidates.id,
          name: candidates.firstName,
          lastName: candidates.lastName,
          applicationId: applications.id,
          jobId: applications.jobId,
          jobTitle: jobs.title,
          stageName: jobStages.name,
          stageKind: jobStages.kind,
        })
        .from(candidates)
        .innerJoin(
          applications,
          and(
            eq(applications.candidateId, candidates.id),
            eq(applications.workspaceId, liveState.workspaceId),
          ),
        )
        .innerJoin(jobs, eq(jobs.id, applications.jobId))
        .innerJoin(jobStages, eq(jobStages.id, applications.currentStageId))
        .where(eq(candidates.email, candidateEmail!))
        .limit(1);
      expect(target?.id).toBeTruthy();

      expect(target?.stageKind, "Use a hired test application.").toBe("hired");
      const fullNameSearch = await searchWorkspace(candidateName!);
      expect(fullNameSearch.candidates).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: target!.id }),
        ]),
      );
      await expect(
        resolveCandidateReference(candidateShortName),
      ).resolves.toMatchObject({
        status: "resolved",
        candidate: { id: target!.id },
      });
      await expect(
        resolveCandidateApplication({
          candidateId: target!.id,
          jobQuery: target!.jobTitle,
          applicationId: null,
        }),
      ).resolves.toMatchObject({
        status: "resolved",
        application: { applicationId: target!.applicationId },
      });

      const aiConfig = await getWorkspaceAiConfig(liveState.workspaceId);
      expect(aiConfig).not.toBeNull();
      const tools = toolsForProvider(
        buildTryJobsTools({
          workspaceId: liveState.workspaceId,
          userId: liveState.userId,
          activeCandidateId: target!.id,
        }),
        aiConfig!.provider,
      );
      const system = buildTryJobsSystemPrompt({
        workspaceName: "Syntrix",
        userName: liveState.userName,
        role: "owner",
        today: new Intl.DateTimeFormat("en-US", { dateStyle: "full" }).format(
          new Date(),
        ),
        activeCandidateId: target!.id,
      });
      const writeWasProposed = (result: { steps: Array<{ toolCalls?: Array<{ toolName: string }> }> }) =>
        result.steps
          .flatMap((step) => step.toolCalls ?? [])
          .some((call) => AGENT_WRITE_TOOLS.some((name) => name === call.toolName));

      const nextStageTool = (
        tools.nextCandidateStage as unknown as {
          execute: (input: { candidateId: string | null }) => Promise<{
            found: boolean;
            applications?: Array<{
              applicationId: string;
              currentStage: string | null;
              nextStage: { id: string; name: string; order: number } | null;
            }>;
          }>;
        }
      ).execute;
      const nextStage = await nextStageTool({ candidateId: null });
      expect(nextStage.found).toBe(true);
      expect(nextStage.applications).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            applicationId: target!.applicationId,
            currentStage: target!.stageName,
            nextStage: null,
          }),
        ]),
      );

      const reviewCandidateTool = (
        tools.reviewCandidate as unknown as {
          execute: (input: {
            candidateId: string;
            applicationId: string | null;
            generateScore: boolean;
          }) => Promise<{ reviewed: boolean; found: boolean; application?: unknown }>;
        }
      ).execute;
      await expect(
        reviewCandidateTool({
          candidateId: target!.id,
          applicationId: target!.applicationId,
          generateScore: false,
        }),
      ).resolves.toMatchObject({
        reviewed: true,
        found: true,
        application: { applicationId: target!.applicationId },
      });

      const hiringBriefTool = (
        tools.hiringBrief as unknown as {
          execute: () => Promise<{
            candidatesToReview: unknown[];
            jobsAtRisk: unknown[];
            interviewsToday: unknown[];
            taskCounts: Record<string, number>;
          }>;
        }
      ).execute;
      await expect(hiringBriefTool()).resolves.toMatchObject({
        candidatesToReview: expect.any(Array),
        jobsAtRisk: expect.any(Array),
        interviewsToday: expect.any(Array),
        taskCounts: expect.any(Object),
      });
      const run = (prompt: string) =>
        generateText({
          model: getModel(aiConfig!),
          instructions: system,
          tools,
          prompt,
          stopWhen: isStepCount(8),
          maxOutputTokens: 1_200,
        });

      const recentActions = (
        tools.recentAgentActions as unknown as {
          execute: (input: { limit: number }) => Promise<{
            actions: Array<{
              receiptId: string;
              toolName: string;
              status: string;
              success: boolean | null;
              undoable: boolean;
            }>;
          }>;
        }
      ).execute;
      const actionHistory = await recentActions({ limit: 5 });
      expect(actionHistory.actions).toBeInstanceOf(Array);
      for (const action of actionHistory.actions) {
        expect(action.receiptId).toEqual(expect.any(String));
        expect(action.toolName).toEqual(expect.any(String));
        expect(["processing", "completed", "failed"]).toContain(action.status);
        expect(typeof action.undoable).toBe("boolean");
      }

      const profile = await run(
        `Using live workspace data, find the candidate with email ${candidateEmail} and tell me their current role, application status, and latest AI evaluation. Do not change anything.`,
      );
      expect(profile.steps.flatMap((step) => step.toolCalls ?? []).some((call) =>
        ["resolveCandidate", "searchCandidates", "candidateProfile", "getCandidateScore"].includes(call.toolName),
      )).toBe(true);
      expect(
        profile.text.toLowerCase().includes(target!.jobTitle.toLowerCase()) ||
          /hired|strong_yes/i.test(profile.text),
      ).toBe(true);
      expect(writeWasProposed(profile)).toBe(false);

      const contextualOpinion = await run(
        "I am looking at the candidate profile currently. What do you think about this candidate? Give me an evidence-based recruiting read and the most useful next step. Do not change anything.",
      );
      expect(contextualOpinion.steps.flatMap((step) => step.toolCalls ?? []).some((call) =>
        ["reviewCandidate", "candidateProfile", "getCandidateScore", "generateCandidateScore"].includes(call.toolName),
      )).toBe(true);
      expect(contextualOpinion.text.length).toBeGreaterThan(50);
      expect(writeWasProposed(contextualOpinion)).toBe(false);

      const terminalMove = await run(
        "Advance this candidate to the next stage. Prepare the read only explanation, but do not change anything.",
      );
      expect(terminalMove.steps.flatMap((step) => step.toolCalls ?? []).some((call) =>
        ["nextCandidateStage", "candidateProfile"].includes(call.toolName),
      )).toBe(true);
      expect(terminalMove.text).toMatch(/already|hired|final|next stage|pipeline/i);
      expect(writeWasProposed(terminalMove)).toBe(false);

      const review = await run(
        `Review ${candidateName}'s CV against the role from their application. Give an evidence-based pass/no-pass read. Do not change anything.`,
      );
      expect(review.steps.flatMap((step) => step.toolCalls ?? []).some((call) =>
        ["resolveCandidate", "reviewCandidate", "candidateProfile", "getCandidateScore", "generateCandidateScore"].includes(call.toolName),
      )).toBe(true);
      expect(review.text.length).toBeGreaterThan(40);
      expect(writeWasProposed(review)).toBe(false);

      const draft = await run(
        `Draft, but do not send, a short follow-up email to ${candidateFirstName} about their interview. Use their real candidate context and clearly label it as a draft.`,
      );
      expect(draft.steps.flatMap((step) => step.toolCalls ?? []).some((call) =>
        call.toolName === "draftCandidateEmail",
      )).toBe(true);
      expect(draft.steps.flatMap((step) => step.toolCalls ?? []).some((call) =>
        call.toolName === "sendCandidateEmail",
      )).toBe(false);
      expect(draft.text.length).toBeGreaterThan(20);

      const brief = await run(
        `Prepare an interview brief for ${candidateName}'s application, including role context and useful focus areas. Do not schedule anything.`,
      );
      expect(brief.steps.flatMap((step) => step.toolCalls ?? []).some((call) =>
        ["candidateProfile", "interviewBrief"].includes(call.toolName),
      )).toBe(true);
      expect(brief.text.length).toBeGreaterThan(30);
      expect(writeWasProposed(brief)).toBe(false);

      const history = await run(
        "What did TryJobs do recently? Show me a compact summary. Do not change anything.",
      );
      expect(history.steps.flatMap((step) => step.toolCalls ?? []).some((call) =>
        call.toolName === "recentAgentActions",
      )).toBe(true);
      expect(history.text.length).toBeGreaterThan(20);
      expect(writeWasProposed(history)).toBe(false);
    },
    180_000,
  );
});
