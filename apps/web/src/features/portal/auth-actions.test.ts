import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  methods: {
    password: true,
    accessCode: true,
    magicLink: false,
    passkey: false,
    oauth: { google: false, github: false, linkedin: false },
  } as Record<string, unknown>,
  rateOk: true,
  session: null as { candidateId: string; workspaceId: string; email: string } | null,
  verifyPasswordLogin: vi.fn(),
  createPortalCandidate: vi.fn(),
  setCandidatePassword: vi.fn(),
  regenerateRecoveryCodes: vi.fn(async () => ["AAAA-BBBB-CCCC-DDDD"]),
  establishPortalSession: vi.fn(async () => undefined),
  consumeOneTimeCode: vi.fn(),
  findActiveCandidateByEmail: vi.fn(),
  issueOneTimeCode: vi.fn(async () => ({ code: "x".repeat(32), expiresAt: new Date() })),
  hasCandidatePassword: vi.fn(async () => false),
  audit: vi.fn(async () => undefined),
  send: vi.fn(async () => undefined),
  createElement: vi.fn(),
  portalPasswordResetSubject: vi.fn(() => "localized-reset-subject"),
  portalSignupSubject: vi.fn(() => "localized-signup-subject"),
  createSignupToken: vi.fn(async () => "signup-token"),
  peekSignupToken: vi.fn(),
  consumeSignupToken: vi.fn(),
  resolvePortalSignupEmail: vi.fn(),
  pending: [] as Promise<unknown>[],
  sender: { send: vi.fn() } as { send: ReturnType<typeof vi.fn> } | null,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => m.session ? { value: "verified-session" } : undefined, set: vi.fn(), delete: vi.fn() }),
  headers: async () => new Headers({ "user-agent": "vitest" }),
}));
vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => {
    m.pending.push(new Promise((resolve) => setTimeout(resolve, 0)).then(task));
  },
}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), createElement: m.createElement }));
vi.mock("@tryjobs/db", () => ({ candidates: {}, db: {} }));
vi.mock("@tryjobs/emails", () => ({
  PortalPasswordResetEmail: "PortalPasswordResetEmail",
  PortalSignupEmail: "PortalSignupEmail",
  portalPasswordResetSubject: m.portalPasswordResetSubject,
  portalSignupSubject: m.portalSignupSubject,
}));
vi.mock("@/lib/portal-auth", () => ({
  PORTAL_SESSION_COOKIE: "tryjobs_portal_session",
  consumeSignupToken: m.consumeSignupToken,
  createSignupToken: m.createSignupToken,
  peekSignupToken: m.peekSignupToken,
  getSinglePortalWorkspace: async () => ({ id: "ws1", slug: "acme" }),
  resolvePortalSession: vi.fn(async () => m.session),
  revokeOtherPortalSessions: vi.fn(),
}));
vi.mock("@/lib/portal-auth-methods", () => ({ getPortalAuthMethods: async () => m.methods }));
vi.mock("@/lib/portal-credentials", () => ({
  auditPortalEvent: m.audit,
  consumeOneTimeCode: m.consumeOneTimeCode,
  consumeRecoveryCode: vi.fn(),
  countRecoveryCodes: vi.fn(async () => 8),
  createPortalCandidate: m.createPortalCandidate,
  findActiveCandidateByEmail: m.findActiveCandidateByEmail,
  hasCandidatePassword: m.hasCandidatePassword,
  issueOneTimeCode: m.issueOneTimeCode,
  regenerateRecoveryCodes: m.regenerateRecoveryCodes,
  resolvePortalSignupEmail: m.resolvePortalSignupEmail,
  setCandidatePassword: m.setCandidatePassword,
  verifyCandidatePassword: vi.fn(),
  verifyPasswordLogin: m.verifyPasswordLogin,
}));
vi.mock("@/lib/portal-rate-limit", () => ({
  currentOriginHash: async () => "origin",
  passesPortalRateLimit: async () => m.rateOk,
}));
vi.mock("@/lib/portal-session", () => ({ establishPortalSession: m.establishPortalSession }));
vi.mock("@/lib/email", () => ({ getWorkspaceEmailSender: async () => m.sender }));
vi.mock("@/lib/logger", () => ({ createLogger: () => ({ error: vi.fn(), info: vi.fn(), warn: vi.fn() }) }));
vi.mock("@/lib/public-origin", () => ({ getTryJobsPublicOrigin: () => "http://localhost:3000" }));

import {
  completePortalSignupAction,
  loginPortalPasswordAction,
  redeemPortalAccessCodeAction,
  registerPortalPasswordAction,
  requestPortalPasswordResetEmailAction,
  requestPortalSignupAction,
} from "./auth-actions";

vi.mock("next-intl/server", async () => (await import("@/test-support/intl-server-mock")).intlServerMock);

beforeEach(() => {
  vi.clearAllMocks();
  m.rateOk = true;
  m.session = null;
  m.pending.length = 0;
  m.resolvePortalSignupEmail.mockResolvedValue({ status: "new" });
  m.hasCandidatePassword.mockResolvedValue(false);
  m.methods = {
    password: true,
    accessCode: true,
    magicLink: false,
    passkey: false,
    oauth: { google: false, github: false, linkedin: false },
  };
  m.sender = { send: m.send };
});

describe("loginPortalPasswordAction", () => {
  it("gives the same answer for unknown email and wrong password", async () => {
    m.verifyPasswordLogin.mockResolvedValue(null);
    const a = await loginPortalPasswordAction({ email: "known@x.com", password: "wrong-pass-1" });
    const b = await loginPortalPasswordAction({ email: "ghost@x.com", password: "wrong-pass-1" });
    expect(a).toEqual(b);
    expect(a).toEqual({ ok: false, error: "Incorrect email or password." });
    expect(m.establishPortalSession).not.toHaveBeenCalled();
  });

  it("does not reveal whether password sign-in is off", async () => {
    m.methods.password = false;
    const r = await loginPortalPasswordAction({ email: "a@x.com", password: "whatever-1" });
    expect(r).toEqual({ ok: false, error: "Incorrect email or password." });
    expect(m.verifyPasswordLogin).not.toHaveBeenCalled();
  });

  it("stops before touching credentials when rate limited", async () => {
    m.rateOk = false;
    const r = await loginPortalPasswordAction({ email: "a@x.com", password: "whatever-1" });
    expect(r.ok).toBe(false);
    expect(m.verifyPasswordLogin).not.toHaveBeenCalled();
  });

  it("starts a rotated session, audits it and only follows /portal redirects", async () => {
    m.verifyPasswordLogin.mockResolvedValue({ candidateId: "c1" });
    const ok = await loginPortalPasswordAction({ email: "a@x.com", password: "good-pass-12", next: "https://evil.example" });
    expect(ok).toEqual({ ok: true, redirectTo: "/portal/dashboard" });
    expect(m.establishPortalSession).toHaveBeenCalledWith("c1", "ws1", "vitest");
    expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "portal.login", metadata: { method: "password" } }));
    const inside = await loginPortalPasswordAction({ email: "a@x.com", password: "good-pass-12", next: "/portal/jobs" });
    expect(inside).toEqual({ ok: true, redirectTo: "/portal/jobs" });
  });
});

describe("registerPortalPasswordAction", () => {
  const input = { email: "new@x.com", password: "a-decent-password", firstName: "Nia", lastName: "L" };

  it("sets a password only after identity proof, returns recovery codes and rotates the session", async () => {
    m.session = { candidateId: "c9", workspaceId: "ws1", email: input.email };
    const r = await registerPortalPasswordAction(input);
    expect(r).toMatchObject({ ok: true, recoveryCodes: ["AAAA-BBBB-CCCC-DDDD"] });
    expect(m.setCandidatePassword).toHaveBeenCalledWith("c9", "ws1", "a-decent-password");
    expect(m.establishPortalSession).toHaveBeenCalled();
  });

  it("never reserves an unverified email for access to future applications", async () => {
    m.createPortalCandidate.mockResolvedValue("c9");
    const r = await registerPortalPasswordAction(input);
    expect(r.ok).toBe(false);
    expect(m.setCandidatePassword).not.toHaveBeenCalled();
    expect(m.establishPortalSession).not.toHaveBeenCalled();
    expect(m.createPortalCandidate).not.toHaveBeenCalled();
  });

  it.each([
    { candidateId: "c9", workspaceId: "other", email: input.email },
    { candidateId: "c9", workspaceId: "ws1", email: "someone-else@x.com" },
  ])("rejects a session for another workspace or email", async (session) => {
    m.session = session;
    expect((await registerPortalPasswordAction(input)).ok).toBe(false);
    expect(m.setCandidatePassword).not.toHaveBeenCalled();
  });

  it("cannot replace an existing password without the current password", async () => {
    m.session = { candidateId: "c9", workspaceId: "ws1", email: input.email };
    m.hasCandidatePassword.mockResolvedValue(true);
    expect((await registerPortalPasswordAction(input)).ok).toBe(false);
    expect(m.setCandidatePassword).not.toHaveBeenCalled();
  });

  it("rejects weak passwords before creating anything", async () => {
    const r = await registerPortalPasswordAction({ ...input, password: "short" });
    expect(r.ok).toBe(false);
    expect(m.createPortalCandidate).not.toHaveBeenCalled();
  });

  it("is refused when password sign-in is not offered", async () => {
    m.methods.password = false;
    expect((await registerPortalPasswordAction(input)).ok).toBe(false);
    expect(m.createPortalCandidate).not.toHaveBeenCalled();
  });
});

describe("redeemPortalAccessCodeAction", () => {
  const code = "c".repeat(32);

  it("is refused when access codes are off", async () => {
    m.methods.accessCode = false;
    const r = await redeemPortalAccessCodeAction({ code });
    expect(r.ok).toBe(false);
    expect(m.consumeOneTimeCode).not.toHaveBeenCalled();
  });

  it("sends first-time candidates to set a password", async () => {
    m.consumeOneTimeCode.mockResolvedValue({ candidateId: "c1" });
    m.hasCandidatePassword.mockResolvedValue(false);
    expect(await redeemPortalAccessCodeAction({ code })).toEqual({ ok: true, redirectTo: "/portal/profile?setup=password" });
    m.hasCandidatePassword.mockResolvedValue(true);
    expect(await redeemPortalAccessCodeAction({ code })).toEqual({ ok: true, redirectTo: "/portal/dashboard" });
  });

  it("rejects used/expired codes with one generic message", async () => {
    m.consumeOneTimeCode.mockResolvedValue(null);
    const r = await redeemPortalAccessCodeAction({ code });
    expect(r).toEqual({ ok: false, error: "This access code is invalid, expired or already used." });
    expect(m.establishPortalSession).not.toHaveBeenCalled();
  });
});

describe("requestPortalPasswordResetEmailAction", () => {
  it("answers identically for known and unknown emails", async () => {
    m.findActiveCandidateByEmail.mockResolvedValueOnce({ id: "c1", email: "k@x.com", firstName: "K" });
    const known = await requestPortalPasswordResetEmailAction({ email: "k@x.com" });
    m.findActiveCandidateByEmail.mockResolvedValueOnce(null);
    const unknown = await requestPortalPasswordResetEmailAction({ email: "ghost@x.com" });
    expect(known).toEqual(unknown);
    expect(m.send).toHaveBeenCalledTimes(1);
  });

  it("uses the candidate's saved locale for the reset subject and template", async () => {
    m.findActiveCandidateByEmail.mockResolvedValueOnce({
      id: "c1",
      email: "k@x.com",
      firstName: "Casey",
      preferredEmailLocale: "nl-NL",
    });

    await requestPortalPasswordResetEmailAction({ email: "k@x.com" });

    expect(m.portalPasswordResetSubject).toHaveBeenCalledWith("nl-NL");
    expect(m.send).toHaveBeenCalledWith(expect.objectContaining({
      subject: "localized-reset-subject",
    }));
    expect(m.createElement).toHaveBeenCalledWith("PortalPasswordResetEmail", expect.objectContaining({
      candidateName: "Casey",
      locale: "nl-NL",
    }));
  });

  it("works without email by pointing to recovery codes", async () => {
    m.sender = null;
    const r = await requestPortalPasswordResetEmailAction({ email: "k@x.com" });
    expect(r.ok).toBe(false);
    expect(m.issueOneTimeCode).not.toHaveBeenCalled();
  });
});

describe("requestPortalSignupAction", () => {
  const existing = (hasPassword: boolean) => ({
    status: "existing",
    candidate: { id: "c1", firstName: "Casey", preferredEmailLocale: "nl-NL" },
    hasPassword,
  });

  beforeEach(() => {
    m.methods.signup = true;
  });

  it("is refused, and sends nothing, while account creation is off", async () => {
    m.methods.signup = false;
    const r = await requestPortalSignupAction({ email: "new@x.com" });
    await Promise.all(m.pending);
    expect(r).toEqual({ ok: false, error: "Creating an account isn't available on this portal." });
    expect(m.createSignupToken).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });

  it("is refused when outgoing email stopped working", async () => {
    m.sender = null;
    const r = await requestPortalSignupAction({ email: "new@x.com" });
    await Promise.all(m.pending);
    expect(r.ok).toBe(false);
    expect(m.createSignupToken).not.toHaveBeenCalled();
  });

  it("emails a confirmation link without creating anything", async () => {
    const r = await requestPortalSignupAction({ email: "New@X.com" });
    await Promise.all(m.pending);
    expect(r).toEqual({ ok: true });
    expect(m.createSignupToken).toHaveBeenCalledWith("ws1", "new@x.com");
    expect(m.send).toHaveBeenCalledWith(expect.objectContaining({
      to: "new@x.com",
      subject: "localized-signup-subject",
    }));
    expect(m.createElement).toHaveBeenCalledWith("PortalSignupEmail", expect.objectContaining({
      confirmUrl: "http://localhost:3000/portal/signup?token=signup-token",
      locale: "en",
    }));
    expect(m.createPortalCandidate).not.toHaveBeenCalled();
    expect(m.setCandidatePassword).not.toHaveBeenCalled();
    expect(m.establishPortalSession).not.toHaveBeenCalled();
  });

  it("puts the portal page to come back to in the link, and nothing from another site", async () => {
    const next = "/portal/dashboard?utm_source=jooble&utm_medium=job_feed";
    await requestPortalSignupAction({ email: "new@x.com", next });
    await Promise.all(m.pending);
    expect(m.createElement).toHaveBeenLastCalledWith("PortalSignupEmail", expect.objectContaining({
      confirmUrl: `http://localhost:3000/portal/signup?token=signup-token&next=${encodeURIComponent(next)}`,
    }));

    for (const refused of ["https://evil.example", "//evil.example/portal", `/portal?${"x".repeat(2000)}`]) {
      await requestPortalSignupAction({ email: "new@x.com", next: refused });
      await Promise.all(m.pending);
      expect(m.createElement).toHaveBeenLastCalledWith("PortalSignupEmail", expect.objectContaining({
        confirmUrl: "http://localhost:3000/portal/signup?token=signup-token",
      }));
    }
  });

  it("answers the same for new, known, removed and rate-limited addresses", async () => {
    const fresh = await requestPortalSignupAction({ email: "new@x.com" });
    m.resolvePortalSignupEmail.mockResolvedValue(existing(true));
    const known = await requestPortalSignupAction({ email: "known@x.com" });
    m.resolvePortalSignupEmail.mockResolvedValue({ status: "removed" });
    const removed = await requestPortalSignupAction({ email: "gone@x.com" });
    m.rateOk = false;
    const limited = await requestPortalSignupAction({ email: "new@x.com" });
    await Promise.all(m.pending);
    expect(known).toEqual(fresh);
    expect(removed).toEqual(fresh);
    expect(limited).toEqual(fresh);
  });

  it("never mails an address whose candidate was removed", async () => {
    m.resolvePortalSignupEmail.mockResolvedValue({ status: "removed" });
    await requestPortalSignupAction({ email: "gone@x.com" });
    await Promise.all(m.pending);
    expect(m.createSignupToken).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });

  it("stops before issuing a link when rate limited", async () => {
    m.rateOk = false;
    await requestPortalSignupAction({ email: "new@x.com" });
    await Promise.all(m.pending);
    expect(m.createSignupToken).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });

  it("writes to an existing candidate in their saved language", async () => {
    m.resolvePortalSignupEmail.mockResolvedValue(existing(false));
    await requestPortalSignupAction({ email: "known@x.com" });
    await Promise.all(m.pending);
    expect(m.portalSignupSubject).toHaveBeenCalledWith("nl-NL");
    expect(m.createElement).toHaveBeenCalledWith("PortalSignupEmail", expect.objectContaining({
      candidateName: "Casey",
      locale: "nl-NL",
    }));
  });

  it("rejects a malformed address", async () => {
    const r = await requestPortalSignupAction({ email: "not-an-email" });
    await Promise.all(m.pending);
    expect(r).toEqual({ ok: false, error: "Enter a valid email address." });
    expect(m.createSignupToken).not.toHaveBeenCalled();
  });
});

describe("completePortalSignupAction", () => {
  const token = "t".repeat(64);
  const input = { token, password: "a-decent-password", firstName: "Nia", lastName: "L" };
  const invalid = "This link is invalid, expired or already used. Request a new one from the sign-in page.";

  beforeEach(() => {
    m.methods.signup = true;
    m.peekSignupToken.mockResolvedValue({ email: "new@x.com", workspaceId: "ws1" });
    m.consumeSignupToken.mockResolvedValue({ email: "new@x.com", workspaceId: "ws1" });
    m.createPortalCandidate.mockResolvedValue("c9");
  });

  function expectNothingChanged() {
    expect(m.createPortalCandidate).not.toHaveBeenCalled();
    expect(m.setCandidatePassword).not.toHaveBeenCalled();
    expect(m.establishPortalSession).not.toHaveBeenCalled();
  }

  it("creates the candidate for the confirmed address, never one sent by the browser", async () => {
    const r = await completePortalSignupAction({ ...input, email: "victim@x.com" } as typeof input);
    expect(r).toEqual({ ok: true, recoveryCodes: ["AAAA-BBBB-CCCC-DDDD"], redirectTo: "/portal/dashboard" });
    expect(m.createPortalCandidate).toHaveBeenCalledWith({
      workspaceId: "ws1",
      email: "new@x.com",
      firstName: "Nia",
      lastName: "L",
      preferredEmailLocale: "en",
    });
    expect(m.setCandidatePassword).toHaveBeenCalledWith("c9", "ws1", "a-decent-password");
    expect(m.establishPortalSession).toHaveBeenCalledWith("c9", "ws1", "vitest");
    expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: "portal.register",
      candidateId: "c9",
      email: "new@x.com",
      metadata: { method: "email_signup" },
    }));
  });

  it("opens the portal page the link named, never another site", async () => {
    const next = "/portal/dashboard?utm_source=jooble";
    expect(await completePortalSignupAction({ ...input, next })).toMatchObject({ ok: true, redirectTo: next });
    expect(await completePortalSignupAction({ ...input, next: "https://evil.example" })).toMatchObject({
      ok: true,
      redirectTo: "/portal/dashboard",
    });
  });

  it("gives an address that already applied a password without creating a second candidate", async () => {
    m.resolvePortalSignupEmail.mockResolvedValue({
      status: "existing",
      candidate: { id: "c1", firstName: "Casey", preferredEmailLocale: null },
      hasPassword: false,
    });
    const r = await completePortalSignupAction({ token, password: "a-decent-password" });
    expect(r.ok).toBe(true);
    expect(m.createPortalCandidate).not.toHaveBeenCalled();
    expect(m.setCandidatePassword).toHaveBeenCalledWith("c1", "ws1", "a-decent-password");
    expect(m.establishPortalSession).toHaveBeenCalledWith("c1", "ws1", "vitest");
    expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "portal.password_set" }));
  });

  it("never replaces the password of an account that already has one", async () => {
    m.resolvePortalSignupEmail.mockResolvedValue({
      status: "existing",
      candidate: { id: "c1", firstName: "Casey", preferredEmailLocale: null },
      hasPassword: true,
    });
    const r = await completePortalSignupAction(input);
    expect(r).toEqual({ ok: false, error: "This email already has an account. Sign in or reset your password." });
    expect(m.consumeSignupToken).not.toHaveBeenCalled();
    expectNothingChanged();
  });

  it.each([
    ["unknown or expired", null],
    ["issued for another workspace", { email: "new@x.com", workspaceId: "other" }],
  ])("rejects a link that is %s", async (_label, peeked) => {
    m.peekSignupToken.mockResolvedValue(peeked);
    expect(await completePortalSignupAction(input)).toEqual({ ok: false, error: invalid });
    expect(m.consumeSignupToken).not.toHaveBeenCalled();
    expectNothingChanged();
  });

  it("rejects a link that was used between opening and submitting the form", async () => {
    m.consumeSignupToken.mockResolvedValue(null);
    expect(await completePortalSignupAction(input)).toEqual({ ok: false, error: invalid });
    expectNothingChanged();
  });

  it("does not bring back a removed candidate", async () => {
    m.resolvePortalSignupEmail.mockResolvedValue({ status: "removed" });
    expect(await completePortalSignupAction(input)).toEqual({ ok: false, error: invalid });
    expectNothingChanged();
  });

  it("keeps the link usable when the name or password needs fixing", async () => {
    const weak = await completePortalSignupAction({ ...input, password: "short" });
    const nameless = await completePortalSignupAction({ ...input, firstName: "  " });
    expect(weak.ok).toBe(false);
    expect(nameless).toEqual({ ok: false, error: "Enter your first name." });
    expect(m.consumeSignupToken).not.toHaveBeenCalled();
    expectNothingChanged();
  });

  it("uses the record created meanwhile by an application instead of failing", async () => {
    m.createPortalCandidate.mockResolvedValue(null);
    m.resolvePortalSignupEmail
      .mockResolvedValueOnce({ status: "new" })
      .mockResolvedValueOnce({
        status: "existing",
        candidate: { id: "c7", firstName: "Nia", preferredEmailLocale: null },
        hasPassword: false,
      });
    const r = await completePortalSignupAction(input);
    expect(r.ok).toBe(true);
    expect(m.setCandidatePassword).toHaveBeenCalledWith("c7", "ws1", "a-decent-password");
  });

  it("is refused while account creation is off, even with a valid link", async () => {
    m.methods.signup = false;
    const r = await completePortalSignupAction(input);
    expect(r.ok).toBe(false);
    expect(m.peekSignupToken).not.toHaveBeenCalled();
    expectNothingChanged();
  });

  it("stops before reading the link when rate limited", async () => {
    m.rateOk = false;
    const r = await completePortalSignupAction(input);
    expect(r.ok).toBe(false);
    expect(m.peekSignupToken).not.toHaveBeenCalled();
  });
});
