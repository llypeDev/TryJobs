import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  confidentialJobOfEvent: vi.fn(),
  select: vi.fn(),
  insert: vi.fn(),
  chat: vi.fn(async () => undefined),
  telegram: vi.fn(async () => undefined),
  slack: vi.fn(async () => undefined),
  outlook: vi.fn(async () => undefined),
  zoom: vi.fn(async () => undefined),
  inbox: vi.fn(async () => undefined),
  workflows: vi.fn(async () => true),
  domainEvent: vi.fn(async () => ({ eventId: "event-1" })),
}));

vi.mock("server-only", () => ({}));
vi.mock("@tryjobs/db", () => ({
  db: { select: mocks.select, insert: mocks.insert },
  webhookEndpoints: { workspaceId: "workspace_id", enabled: "enabled" },
  webhookDeliveries: {},
}));
vi.mock("@/features/jobs/confidential", () => ({
  confidentialJobOfEvent: mocks.confidentialJobOfEvent,
}));
vi.mock("./dispatch", () => ({ dispatchDueWebhooks: vi.fn(async () => undefined) }));
vi.mock("@/server/notify/slack", () => ({ notifySlackEvent: mocks.slack }));
vi.mock("@/server/notify/dispatch", () => ({
  notifyChatEvent: mocks.chat,
  notifyTelegramEvent: mocks.telegram,
}));
vi.mock("@/server/notify/inbox", () => ({ notifyInboxEvent: mocks.inbox }));
vi.mock("@/server/notify/outlook", () => ({ notifyOutlookEvent: mocks.outlook }));
vi.mock("@/server/notify/zoom", () => ({ notifyZoomEvent: mocks.zoom }));
vi.mock("@/features/automations/dispatch", () => ({ dispatchWorkflowEvent: mocks.workflows }));
vi.mock("@/server/events/emit", () => ({ emitDomainEvent: mocks.domainEvent }));

import { emitWebhookEvent } from "./emit";

const JOB = "0b8f6f0e-6f0b-4d55-9d43-3d0f8a0c1a11";
const outward = () => [mocks.chat, mocks.telegram, mocks.slack, mocks.outlook, mocks.zoom];

describe("events of a confidential job", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // No webhook endpoint is subscribed: the question is whether they are read at all.
    mocks.select.mockReturnValue({
      from: () => ({ where: async () => [] }),
    });
  });

  it("go to no webhook, no chat channel and no automation, and still reach the inbox", async () => {
    mocks.confidentialJobOfEvent.mockResolvedValue({
      id: JOB,
      department: null,
      region: null,
      confidential: true,
    });
    await emitWebhookEvent("workspace-1", "job.published", { job: { id: JOB, title: "Quiet" } }, {
      actorId: "user-1",
    });

    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
    for (const notify of outward()) expect(notify).not.toHaveBeenCalled();
    expect(mocks.workflows).not.toHaveBeenCalled();
    // The inbox narrows its own recipients to members who can open the job.
    expect(mocks.inbox).toHaveBeenCalledWith(
      "workspace-1",
      "job.published",
      { job: { id: JOB, title: "Quiet" } },
      "user-1",
      undefined,
    );
    // The event itself is still recorded.
    expect(mocks.domainEvent).toHaveBeenCalledTimes(1);
  });

  it("are held back when the job cannot be looked up", async () => {
    mocks.confidentialJobOfEvent.mockRejectedValue(new Error("database is away"));
    await emitWebhookEvent("workspace-1", "application.created", { application: { jobId: JOB } });

    expect(mocks.select).not.toHaveBeenCalled();
    for (const notify of outward()) expect(notify).not.toHaveBeenCalled();
    expect(mocks.workflows).not.toHaveBeenCalled();
  });

  it("leave every other event as it was", async () => {
    mocks.confidentialJobOfEvent.mockResolvedValue(null);
    await emitWebhookEvent("workspace-1", "job.published", { job: { id: JOB, title: "Open" } });

    expect(mocks.select).toHaveBeenCalledTimes(1);
    for (const notify of outward()) expect(notify).toHaveBeenCalledTimes(1);
    expect(mocks.inbox).toHaveBeenCalledTimes(1);
    expect(mocks.workflows).toHaveBeenCalledTimes(1);
  });
});
