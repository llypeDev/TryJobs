import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  session: null as { candidateId: string } | null,
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "token" }) }) }));
vi.mock("@/lib/portal-auth", () => ({
  PORTAL_SESSION_COOKIE: "portal-session",
  resolvePortalSession: async () => m.session,
}));

import PortalPage from "./page";

const open = (search: Record<string, string>) => PortalPage({ searchParams: Promise.resolve(search) });
const TAG = "utm_source=jooble&utm_medium=job_feed";

describe("portal entry page", () => {
  beforeEach(() => {
    m.session = null;
  });

  it("keeps where the candidate came from through the sign-in page", async () => {
    await expect(open({ utm_source: "jooble", utm_medium: "job_feed" })).rejects.toThrow(
      `redirect:/portal/login?next=${encodeURIComponent(`/portal/dashboard?${TAG}`)}`,
    );
  });

  it("goes straight to the dashboard with a session, with the same values", async () => {
    m.session = { candidateId: "c1" };
    await expect(open({ utm_source: "jooble", utm_medium: "job_feed" })).rejects.toThrow(
      `redirect:/portal/dashboard?${TAG}`,
    );
  });

  it("carries nothing else, so a link cannot smuggle other parameters in", async () => {
    await expect(open({ next: "https://evil.example", token: "x" })).rejects.toThrow(/^redirect:\/portal\/login$/);
  });
});
