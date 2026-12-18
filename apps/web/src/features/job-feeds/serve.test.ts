import { beforeEach, describe, expect, it, vi } from "vitest";

import { requiresSession } from "@/lib/proxy-routes";

const m = vi.hoisted(() => ({
  loadJobFeed: vi.fn(),
  rootSlug: vi.fn(),
  rateLimit: vi.fn(),
  boardSettings: vi.fn(),
  recordRead: vi.fn(),
  applyContext: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("./data", () => ({ loadJobFeed: m.loadJobFeed }));
vi.mock("@/features/job-boards/data", () => ({
  getJobBoardSettings: m.boardSettings,
  jobBoardApplyContext: m.applyContext,
  recordJobBoardRead: m.recordRead,
}));
vi.mock("@/lib/public-workspace", () => ({ getPublicWorkspaceSlug: m.rootSlug }));
vi.mock("@/server/api/ratelimit", () => ({
  clientIp: () => "203.0.113.7",
  enforceRateLimit: m.rateLimit,
  rateLimitResultFromError: () => null,
}));

import { serveJobFeed } from "./serve";

function loaded(enabled: boolean) {
  return {
    workspace: { id: "ws1", slug: "acme", name: "Acme" },
    settings: { enabled, contactEmail: null },
    jobs: [],
    lastModified: new Date("2026-12-01T00:00:00Z"),
    context: {
      companyName: "Acme",
      boardUrl: "https://careers.example.test/",
      jobUrl: (slug: string) => `https://careers.example.test/jobs/${slug}`,
      contactEmail: null,
      linkedinCompanyId: null,
      labels: { requirements: "Requirements", benefits: "Benefits" },
      compensation: () => null,
    },
  };
}

const BOARD_ON = {
  enabled: true,
  contactEmail: "jobs@example.test",
  companyId: "1234567",
  accountUrl: null,
  lastReadAt: null,
  lastReadBy: null,
  applyEnabled: false,
  applyClientId: null,
  applyHasSecret: false,
};

describe("serveJobFeed", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.rateLimit.mockResolvedValue({ limit: 60, remaining: 59, resetAt: Date.now() + 60_000 });
    m.rootSlug.mockResolvedValue("acme");
    m.applyContext.mockReturnValue(null);
  });

  it("is a public path (no staff session needed)", () => {
    expect(requiresSession("/feeds/jobs.xml")).toBe(false);
    expect(requiresSession("/feeds/jooble.xml")).toBe(false);
    expect(requiresSession("/board/acme/feeds/linkedin.xml")).toBe(false);
  });

  it("answers 404 when feeds are off or the workspace is unknown", async () => {
    m.loadJobFeed.mockResolvedValueOnce(loaded(false));
    expect((await serveJobFeed(new Request("https://h.test/feeds/jobs.xml"), "jobs.xml", null)).status).toBe(404);
    m.loadJobFeed.mockResolvedValueOnce(null);
    expect((await serveJobFeed(new Request("https://h.test/board/x/feeds/jobs.xml"), "jobs.xml", "x")).status).toBe(404);
    m.rootSlug.mockResolvedValueOnce(null);
    expect((await serveJobFeed(new Request("https://h.test/feeds/jobs.xml"), "jobs.xml", null)).status).toBe(404);
  });

  it("answers 404 for unknown files, sites without a feed and sites turned off", async () => {
    m.loadJobFeed.mockResolvedValue(loaded(true));
    m.boardSettings.mockResolvedValue({ jooble: { ...BOARD_ON, enabled: false } });
    for (const file of ["nope.xml", "infojobs.xml", "google.xml", "jooble", "jooble.xml"]) {
      expect((await serveJobFeed(new Request(`https://h.test/feeds/${file}`), file, null)).status, file).toBe(404);
    }
    expect(m.recordRead).not.toHaveBeenCalled();
  });

  it("serves a site's own feed even when the generic one is off, and remembers who read it", async () => {
    m.loadJobFeed.mockResolvedValue(loaded(false));
    m.boardSettings.mockResolvedValue({ jooble: BOARD_ON });
    const request = new Request("https://h.test/feeds/jooble.xml", {
      headers: { "user-agent": "HTTP/1.1 JoobleBot (compatible; https://jooble.org/jooble-bot)" },
    });
    const response = await serveJobFeed(request, "jooble.xml", null);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("<jobs></jobs>");
    expect(m.recordRead).toHaveBeenCalledWith("ws1", "jooble", BOARD_ON, "JoobleBot");
  });

  it("does not count a person opening the address as a read", async () => {
    m.loadJobFeed.mockResolvedValue(loaded(false));
    m.boardSettings.mockResolvedValue({ jooble: BOARD_ON });
    const request = new Request("https://h.test/feeds/jooble.xml", {
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/131 Safari/537.36" },
    });
    expect((await serveJobFeed(request, "jooble.xml", null)).status).toBe(200);
    expect(m.recordRead).not.toHaveBeenCalled();
  });

  it("serves XML with caching headers and honours If-None-Match", async () => {
    m.loadJobFeed.mockResolvedValue(loaded(true));
    m.boardSettings.mockResolvedValue({ linkedin: BOARD_ON });
    const response = await serveJobFeed(new Request("https://h.test/feeds/linkedin.xml"), "linkedin.xml", null);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("public, max-age=900");
    expect(response.headers.get("last-modified")).toBe("Tue, 01 Dec 2026 00:00:00 GMT");
    expect(await response.text()).toContain("<expectedJobCount>0</expectedJobCount>");
    expect(m.loadJobFeed).toHaveBeenCalledWith("acme");

    const etag = response.headers.get("etag")!;
    const again = await serveJobFeed(
      new Request("https://h.test/feeds/linkedin.xml", { headers: { "if-none-match": etag } }),
      "linkedin.xml",
      null,
    );
    expect(again.status).toBe(304);
  });

  it("gives a site's feed where that site sends the applications made on it", async () => {
    m.loadJobFeed.mockResolvedValue(loaded(false));
    m.boardSettings.mockResolvedValue({ talentcom: BOARD_ON });
    const apply = { clientId: null, postUrl: "https://h.test/apply", questionsUrl: () => "https://h.test/questions" };
    m.applyContext.mockReturnValue(apply);
    expect((await serveJobFeed(new Request("https://h.test/feeds/talentcom.xml"), "talentcom.xml", null)).status).toBe(200);
    expect(m.applyContext).toHaveBeenCalledWith(expect.objectContaining({ id: "talentcom", apply: "talent" }), BOARD_ON, "acme");
  });
});
