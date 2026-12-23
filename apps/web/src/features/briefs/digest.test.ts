import { describe, expect, it, vi } from "vitest";

vi.mock("@tryjobs/db", () => ({ db: {}, member: {}, memberBriefs: {}, organization: {}, user: {} }));
vi.mock("@/features/reports/canonical", () => ({ getWorkspaceTimeZone: vi.fn() }));
vi.mock("@/features/workspaces/permissions-server", () => ({ getRolePolicy: vi.fn() }));
vi.mock("@/lib/email/outbox-processor", () => ({ enqueueEmailOutbox: vi.fn(), processEmailOutbox: vi.fn() }));
vi.mock("@/lib/public-origin", () => ({ getTryJobsPublicOrigin: () => "https://tryjobs.example" }));
vi.mock("./service", () => ({
  buildBriefForActor: vi.fn(),
  getCachedBriefSummary: vi.fn(),
  isProactiveBriefsEnabled: vi.fn(),
  pruneBriefDismissals: vi.fn(),
}));

import { makeT } from "@/test-support/translator";

import { briefItemContext, briefItemText } from "./copy";
import { renderBriefDigestHtml } from "./digest";
import { buildBrief, type BriefFacts } from "./rules";

const NOW = new Date("2026-12-15T10:00:00.000Z");

const facts: BriefFacts = {
  now: NOW,
  dayKey: "2026-12-15",
  userId: "user-me",
  can: { createTasks: true, editCandidates: true, collabWrite: true, manageOffers: true },
  noMovement: {
    total: 1,
    items: [
      {
        applicationId: "00000000-0000-4000-8000-000000000001",
        candidateId: "00000000-0000-4000-8000-000000000002",
        name: "Ana <Soto>",
        job: "Backend Engineer",
        stage: "Interview",
        stageId: "00000000-0000-4000-8000-000000000003",
        stageEnteredAt: "2026-11-25T10:00:00.000Z",
        daysInStage: 20,
        slaDays: 14,
      },
    ],
  },
  unowned: null,
  feedbackIOwe: null,
  feedbackOwed: null,
  tasks: null,
  needsReply: null,
  unclosedInterviews: null,
  offersExpiring: {
    total: 1,
    items: [
      {
        offerId: "00000000-0000-4000-8000-000000000004",
        applicationId: "00000000-0000-4000-8000-000000000001",
        candidateId: "00000000-0000-4000-8000-000000000002",
        name: "Ana <Soto>",
        job: "Backend Engineer",
        title: "Senior Backend Engineer",
        expiresAt: "2026-12-15T20:00:00.000Z",
      },
    ],
  },
  offersExpired: null,
};

describe("brief copy", () => {
  it("describes items in plain words", () => {
    const t = makeT("features.briefs");
    const tStages = makeT("labels.pipeline.stages");
    const [stalled] = buildBrief(facts).sections[0]!.items;
    expect(briefItemText(t, tStages, stalled!)).toBe("Ana <Soto> has been in Interview for 20 days");
    expect(briefItemContext(t, tStages, stalled!)).toBe("Backend Engineer · time limit 14 days");
  });
});

describe("renderBriefDigestHtml", () => {
  it("lists the brief with escaped text and absolute links", () => {
    const { subject, html } = renderBriefDigestHtml({
      brief: buildBrief(facts),
      summary: null,
      locale: "en",
      origin: "https://tryjobs.example",
      name: "Robin Example",
    });
    expect(subject).toBe("Your brief: 2 things need you today");
    expect(html).toContain("Good morning, Robin.");
    expect(html).toContain("Ana &lt;Soto&gt; has been in Interview for 20 days");
    expect(html).not.toContain("Ana <Soto>");
    expect(html).toContain('href="https://tryjobs.example/dashboard/candidates/00000000-0000-4000-8000-000000000002?application=00000000-0000-4000-8000-000000000001"');
    expect(html).toContain("The offer to Ana &lt;Soto&gt; expires in 10 hours");
    expect(html).toContain('href="https://tryjobs.example/account"');
  });

  it("uses the member's email language and the AI summary when there is one", () => {
    const { subject, html } = renderBriefDigestHtml({
      brief: buildBrief(facts),
      summary: { source: "ai", sentences: [{ text: "Uma proposta vence hoje.", itemKeys: ["x"] }] },
      locale: "pt-BR",
      origin: "https://tryjobs.example",
      name: "",
    });
    expect(subject).toBe("Seu resumo: 2 itens precisam de você hoje");
    expect(html).toContain("Bom dia.");
    expect(html).toContain("Uma proposta vence hoje.");
  });
});
