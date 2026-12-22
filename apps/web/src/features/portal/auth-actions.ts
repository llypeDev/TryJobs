"use server";

import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { createElement } from "react";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getLocale, getTranslations } from "@/i18n/server";

import { normalizeEmailLocale } from "@tryjobs/config/email-locale";
import { candidates, db } from "@tryjobs/db";
import {
  PortalPasswordResetEmail,
  PortalSignupEmail,
  portalPasswordResetSubject,
  portalSignupSubject,
} from "@tryjobs/emails";
import {
  PORTAL_SESSION_COOKIE,
  consumeSignupToken,
  createSignupToken,
  getSinglePortalWorkspace,
  peekSignupToken,
  resolvePortalSession,
  revokeOtherPortalSessions,
  type PortalSession,
} from "@/lib/portal-auth";
import { getPortalAuthMethods } from "@/lib/portal-auth-methods";
import {
  auditPortalEvent,
  consumeOneTimeCode,
  consumeRecoveryCode,
  countRecoveryCodes,
  createPortalCandidate,
  findActiveCandidateByEmail,
  hasCandidatePassword,
  issueOneTimeCode,
  regenerateRecoveryCodes,
  resolvePortalSignupEmail,
  setCandidatePassword,
  verifyCandidatePassword,
  verifyPasswordLogin,
} from "@/lib/portal-credentials";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  verifyAgainstDummy,
  validatePasswordPolicy,
  type PasswordPolicyCode,
} from "@/lib/portal-password";
import { currentOriginHash, passesPortalRateLimit } from "@/lib/portal-rate-limit";
import { establishPortalSession } from "@/lib/portal-session";
import { getWorkspaceEmailSender } from "@/lib/email";
import { createLogger } from "@/lib/logger";
import { getTryJobsPublicOrigin } from "@/lib/public-origin";
import { magicLinkDelivery } from "@/features/portal/magic-link-delivery";

const log = createLogger("portal-auth-actions");

export type PortalAuthResult =
  | { ok: true; redirectTo?: string; recoveryCodes?: string[]; message?: string }
  | { ok: false; error: string };

type Translate = (key: string, values?: Record<string, string | number>) => string;

function policyMessage(t: Translate, code: PasswordPolicyCode): string {
  switch (code) {
    case "tooShort":
      return t("passwordTooShort", { min: PASSWORD_MIN_LENGTH });
    case "tooLong":
      return t("passwordTooLong", { max: PASSWORD_MAX_LENGTH });
    case "matchesEmail":
      return t("passwordMatchesEmail");
    case "repetitive":
      return t("passwordRepetitive");
  }
}
const emailSchema = z.string().email().max(254).toLowerCase().trim();
const nameSchema = z.string().trim().min(1).max(80);
const codeSchema = z.string().trim().min(8).max(200);

const PORTAL_HOME = "/portal/dashboard";
/** A path and the tracking parameters it may carry. The value also goes into an emailed link. */
const MAX_NEXT_LENGTH = 2000;

async function userAgent(): Promise<string | undefined> {
  return (await headers()).get("user-agent")?.slice(0, 300) ?? undefined;
}

function emailKey(email: string): string {
  return createHash("sha256").update(email).digest("hex").slice(0, 24);
}

async function requireWorkspace() {
  const workspace = await getSinglePortalWorkspace();
  return workspace;
}

async function currentSession(): Promise<
  { session: PortalSession; rawToken: string } | null
> {
  const rawToken = (await cookies()).get(PORTAL_SESSION_COOKIE)?.value;
  if (!rawToken) return null;
  const session = await resolvePortalSession(rawToken);
  return session ? { session, rawToken } : null;
}

// ---------------------------------------------------------------------------
// Registration and password sign-in
// ---------------------------------------------------------------------------

const registerSchema = z.object({
  email: emailSchema,
  password: z.string().max(256),
  firstName: nameSchema,
  lastName: z.string().trim().max(80).default(""),
});

export async function registerPortalPasswordAction(
  input: z.input<typeof registerSchema>,
): Promise<PortalAuthResult> {
  const t = await getTranslations("server.portal.auth");
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: t("registerInvalid") };
  }
  const { email, password } = parsed.data;
  const workspace = await requireWorkspace();
  if (!workspace) return { ok: false, error: t("portalUnavailable") };
  const methods = await getPortalAuthMethods(workspace.id);
  if (!methods.password) {
    return { ok: false, error: t("passwordSignupUnavailable") };
  }
  const origin = await currentOriginHash();
  if (
    !(await passesPortalRateLimit(`register:${workspace.id}:${origin}`, [
      { limit: 5, windowMs: 60 * 60_000 },
      { limit: 20, windowMs: 24 * 60 * 60_000 },
    ]))
  ) {
    return { ok: false, error: t("tooManyAttempts") };
  }
  const policy = validatePasswordPolicy(password, { email });
  if (!policy.ok) return { ok: false, error: policyMessage(t, policy.code) };

  // Public applications and recruiter imports join candidates by email. An
  // unverified registration could reserve somebody else's email and receive
  // their future applications. Only a proven portal identity may set a password.
  const current = await currentSession();
  if (!current || current.session.workspaceId !== workspace.id || current.session.email.toLowerCase() !== email) {
    return {
      ok: false,
      error: t("verifyAccessFirst"),
    };
  }
  const candidateId = current.session.candidateId;
  if (await hasCandidatePassword(candidateId)) {
    return { ok: false, error: t("alreadyHasPassword") };
  }
  await setCandidatePassword(candidateId, workspace.id, password);
  const recoveryCodes = await regenerateRecoveryCodes(candidateId, workspace.id);
  await establishPortalSession(candidateId, workspace.id, await userAgent());
  await auditPortalEvent({
    workspaceId: workspace.id,
    candidateId,
    email,
    action: "portal.register",
    metadata: { method: "password" },
  });
  return { ok: true, recoveryCodes, redirectTo: "/portal/dashboard" };
}

// ---------------------------------------------------------------------------
// Creating an account by confirming an email address
// ---------------------------------------------------------------------------

/**
 * Step one: email a single-use confirmation link. Nothing is created yet. The
 * answer is the same for every address and the lookup runs after the response,
 * so the form cannot be used to find out who has applied.
 */
export async function requestPortalSignupAction(input: {
  email: string;
  /** Portal page to open once the account exists. */
  next?: string;
}): Promise<PortalAuthResult> {
  const t = await getTranslations("server.portal.auth");
  const parsed = emailSchema.safeParse(input.email);
  if (!parsed.success) return { ok: false, error: t("enterValidEmail") };
  const email = parsed.data;
  const workspace = await requireWorkspace();
  if (!workspace) return { ok: false, error: t("portalUnavailable") };
  const workspaceId = workspace.id;
  // Whether accounts can be created depends on the installation, not on the
  // address, so it can be reported before looking anyone up.
  const methods = await getPortalAuthMethods(workspaceId);
  const sender = methods.signup
    ? await getWorkspaceEmailSender(workspaceId).catch(() => null)
    : null;
  if (!sender) return { ok: false, error: t("signupUnavailable") };

  const origin = await currentOriginHash();
  if (
    !(await passesPortalRateLimit(`signupmail:${workspaceId}:${emailKey(email)}`, [
      { limit: 3, windowMs: 60 * 60_000 },
    ])) ||
    !(await passesPortalRateLimit(`signupmailip:${workspaceId}:${origin}`, [
      { limit: 10, windowMs: 60 * 60_000 },
    ]))
  ) {
    return { ok: true };
  }

  // The person asking is the candidate, so the language they are reading the
  // portal in is theirs.
  const requestLocale = normalizeEmailLocale(await getLocale());
  after(async () => {
    try {
      const target = await resolvePortalSignupEmail(workspaceId, email);
      if (target.status === "removed") return;
      const existing = target.status === "existing" ? target.candidate : null;
      const locale = existing?.preferredEmailLocale ?? requestLocale;
      const token = await createSignupToken(workspaceId, email);
      const next = safeNext(input.next);
      const url = `${getTryJobsPublicOrigin()}/portal/signup?token=${token}${
        next === PORTAL_HOME ? "" : `&next=${encodeURIComponent(next)}`
      }`;
      const delivery = magicLinkDelivery({
        nodeEnv: process.env.NODE_ENV,
        hasSender: true,
        email,
      });
      if (delivery === "send") {
        await sender.send({
          to: email,
          subject: portalSignupSubject(locale),
          react: createElement(PortalSignupEmail, {
            candidateName: existing?.firstName,
            confirmUrl: url,
            locale,
          }),
        });
      } else {
        // Development only, for reserved test domains (RFC 2606) that never
        // receive mail. magicLinkDelivery() never returns "log" in production.
        console.info(`[portal] Account confirmation link for ${email}: ${url}`);
      }
    } catch (err) {
      log.error(err, "requestPortalSignupAction failed");
    }
  });
  return { ok: true };
}

const signupCompleteSchema = z.object({
  token: z.string().trim().min(32).max(128),
  password: z.string().max(256),
  firstName: z.string().trim().max(80).default(""),
  lastName: z.string().trim().max(80).default(""),
  next: z.string().optional(),
});

/**
 * Step two: the emailed link proved the address, so the candidate chooses a
 * password. A new address becomes a new candidate; an address that already
 * applied keeps its record and only gains the password.
 */
export async function completePortalSignupAction(
  input: z.input<typeof signupCompleteSchema>,
): Promise<PortalAuthResult> {
  const t = await getTranslations("server.portal.auth");
  const invalid = t("signupLinkInvalid");
  const parsed = signupCompleteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: invalid };
  const { token, password, firstName, lastName } = parsed.data;
  const workspace = await requireWorkspace();
  if (!workspace) return { ok: false, error: t("portalUnavailable") };
  const methods = await getPortalAuthMethods(workspace.id);
  if (!methods.signup) return { ok: false, error: t("signupUnavailable") };
  const origin = await currentOriginHash();
  if (
    !(await passesPortalRateLimit(`signupdone:${workspace.id}:${origin}`, [
      { limit: 10, windowMs: 15 * 60_000 },
    ]))
  ) {
    return { ok: false, error: t("tooManyAttempts") };
  }

  const pending = await peekSignupToken(token);
  if (!pending || pending.workspaceId !== workspace.id) {
    return { ok: false, error: invalid };
  }
  const email = pending.email;
  const target = await resolvePortalSignupEmail(workspace.id, email);
  if (target.status === "removed") return { ok: false, error: invalid };
  if (target.status === "existing" && target.hasPassword) {
    return { ok: false, error: t("signupAlreadyHasAccount") };
  }
  if (target.status === "new" && !firstName) {
    return { ok: false, error: t("signupNameRequired") };
  }
  const policy = validatePasswordPolicy(password, { email });
  if (!policy.ok) return { ok: false, error: policyMessage(t, policy.code) };

  // Everything the candidate can correct was checked above, so a typo never
  // burns the single-use link.
  if (!(await consumeSignupToken(token))) return { ok: false, error: invalid };

  let candidateId: string;
  let created = false;
  if (target.status === "existing") {
    candidateId = target.candidate.id;
  } else {
    const createdId = await createPortalCandidate({
      workspaceId: workspace.id,
      email,
      firstName,
      lastName,
      preferredEmailLocale: normalizeEmailLocale(await getLocale()),
    });
    if (createdId) {
      candidateId = createdId;
      created = true;
    } else {
      // An application or another sign-in created the same address meanwhile.
      const again = await resolvePortalSignupEmail(workspace.id, email);
      if (again.status !== "existing" || again.hasPassword) {
        return { ok: false, error: t("signupFailed") };
      }
      candidateId = again.candidate.id;
    }
  }

  await setCandidatePassword(candidateId, workspace.id, password);
  const recoveryCodes = await regenerateRecoveryCodes(candidateId, workspace.id);
  await establishPortalSession(candidateId, workspace.id, await userAgent());
  await auditPortalEvent({
    workspaceId: workspace.id,
    candidateId,
    email,
    action: created ? "portal.register" : "portal.password_set",
    metadata: created ? { method: "email_signup" } : { via: "email_signup" },
  });
  return { ok: true, recoveryCodes, redirectTo: safeNext(parsed.data.next) };
}

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(256),
  next: z.string().optional(),
});

export async function loginPortalPasswordAction(
  input: z.input<typeof loginSchema>,
): Promise<PortalAuthResult> {
  const t = await getTranslations("server.portal.auth");
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("incorrectLogin") };
  const { email, password } = parsed.data;
  const workspace = await requireWorkspace();
  if (!workspace) return { ok: false, error: t("portalUnavailable") };
  const methods = await getPortalAuthMethods(workspace.id);
  if (!methods.password) return { ok: false, error: t("incorrectLogin") };

  const origin = await currentOriginHash();
  const allowed =
    (await passesPortalRateLimit(
      `pw:${workspace.id}:${emailKey(email)}:${origin}`,
      [
        { limit: 8, windowMs: 15 * 60_000 },
        { limit: 25, windowMs: 24 * 60 * 60_000 },
      ],
    )) &&
    (await passesPortalRateLimit(`pwip:${workspace.id}:${origin}`, [
      { limit: 60, windowMs: 15 * 60_000 },
    ]));
  if (!allowed) return { ok: false, error: t("tooManyAttempts") };

  const result = await verifyPasswordLogin(workspace.id, email, password);
  if (!result) return { ok: false, error: t("incorrectLogin") };

  await establishPortalSession(result.candidateId, workspace.id, await userAgent());
  await auditPortalEvent({
    workspaceId: workspace.id,
    candidateId: result.candidateId,
    email,
    action: "portal.login",
    metadata: { method: "password" },
  });
  return { ok: true, redirectTo: safeNext(parsed.data.next) };
}

/** The portal page to open next, or its home when the value is not one of ours. */
function safeNext(next: unknown): string {
  if (typeof next === "string" && next.length <= MAX_NEXT_LENGTH && next.startsWith("/portal")) return next;
  return PORTAL_HOME;
}

// ---------------------------------------------------------------------------
// Recovery without email
// ---------------------------------------------------------------------------

const recoverSchema = z.object({
  email: emailSchema,
  recoveryCode: z.string().trim().min(8).max(64),
  newPassword: z.string().max(256),
});

export async function recoverPortalPasswordAction(
  input: z.input<typeof recoverSchema>,
): Promise<PortalAuthResult> {
  const t = await getTranslations("server.portal.auth");
  const parsed = recoverSchema.safeParse(input);
  const invalid = t("recoverInvalid");
  if (!parsed.success) return { ok: false, error: invalid };
  const { email, recoveryCode, newPassword } = parsed.data;
  const workspace = await requireWorkspace();
  if (!workspace) return { ok: false, error: t("portalUnavailable") };
  const methods = await getPortalAuthMethods(workspace.id);
  if (!methods.password) return { ok: false, error: invalid };

  const origin = await currentOriginHash();
  if (
    !(await passesPortalRateLimit(
      `recover:${workspace.id}:${emailKey(email)}:${origin}`,
      [
        { limit: 5, windowMs: 15 * 60_000 },
        { limit: 15, windowMs: 24 * 60 * 60_000 },
      ],
    ))
  ) {
    return { ok: false, error: t("tooManyAttempts") };
  }
  const policy = validatePasswordPolicy(newPassword, { email });
  if (!policy.ok) return { ok: false, error: policyMessage(t, policy.code) };

  const candidate = await findActiveCandidateByEmail(workspace.id, email);
  if (!candidate) {
    await verifyAgainstDummy(newPassword);
    return { ok: false, error: invalid };
  }
  if (!(await consumeRecoveryCode(candidate.id, recoveryCode))) {
    return { ok: false, error: invalid };
  }
  await setCandidatePassword(candidate.id, workspace.id, newPassword);
  await revokeOtherPortalSessions(candidate.id);
  await establishPortalSession(candidate.id, workspace.id, await userAgent());
  await auditPortalEvent({
    workspaceId: workspace.id,
    candidateId: candidate.id,
    email,
    action: "portal.password_reset",
    metadata: { via: "recovery_code" },
    severity: "warning",
  });
  const remaining = await countRecoveryCodes(candidate.id);
  return {
    ok: true,
    redirectTo: "/portal/dashboard",
    message: remaining <= 2 ? t("passwordUpdatedLowCodes") : t("passwordUpdated"),
  };
}

// ---------------------------------------------------------------------------
// Access codes and reset links (issued by recruiters; reset also by email)
// ---------------------------------------------------------------------------

export async function redeemPortalAccessCodeAction(input: {
  code: string;
}): Promise<PortalAuthResult> {
  const t = await getTranslations("server.portal.auth");
  const invalid = t("accessCodeInvalid");
  const parsed = codeSchema.safeParse(input.code);
  if (!parsed.success) return { ok: false, error: invalid };
  const workspace = await requireWorkspace();
  if (!workspace) return { ok: false, error: t("portalUnavailable") };
  const methods = await getPortalAuthMethods(workspace.id);
  if (!methods.accessCode) return { ok: false, error: invalid };
  const origin = await currentOriginHash();
  if (
    !(await passesPortalRateLimit(`access:${workspace.id}:${origin}`, [
      { limit: 10, windowMs: 15 * 60_000 },
      { limit: 40, windowMs: 24 * 60 * 60_000 },
    ]))
  ) {
    return { ok: false, error: t("tooManyAttempts") };
  }
  const result = await consumeOneTimeCode("access", parsed.data, workspace.id);
  if (!result) return { ok: false, error: invalid };
  await establishPortalSession(result.candidateId, workspace.id, await userAgent());
  await auditPortalEvent({
    workspaceId: workspace.id,
    candidateId: result.candidateId,
    action: "portal.login",
    metadata: { method: "access_code" },
  });
  const hasPassword = methods.password
    ? await hasCandidatePassword(result.candidateId)
    : true;
  return {
    ok: true,
    redirectTo: hasPassword ? "/portal/dashboard" : "/portal/profile?setup=password",
  };
}

export async function resetPortalPasswordAction(input: {
  code: string;
  newPassword: string;
}): Promise<PortalAuthResult> {
  const t = await getTranslations("server.portal.auth");
  const invalid = t("resetLinkInvalid");
  const parsed = codeSchema.safeParse(input.code);
  if (!parsed.success) return { ok: false, error: invalid };
  const workspace = await requireWorkspace();
  if (!workspace) return { ok: false, error: t("portalUnavailable") };
  const methods = await getPortalAuthMethods(workspace.id);
  if (!methods.password) return { ok: false, error: invalid };
  const origin = await currentOriginHash();
  if (
    !(await passesPortalRateLimit(`reset:${workspace.id}:${origin}`, [
      { limit: 10, windowMs: 15 * 60_000 },
    ]))
  ) {
    return { ok: false, error: t("tooManyAttempts") };
  }
  const policy = validatePasswordPolicy(input.newPassword);
  if (!policy.ok) return { ok: false, error: policyMessage(t, policy.code) };
  const result = await consumeOneTimeCode("reset", parsed.data, workspace.id);
  if (!result) return { ok: false, error: invalid };
  const [cand] = await db
    .select({ email: candidates.email })
    .from(candidates)
    .where(eq(candidates.id, result.candidateId))
    .limit(1);
  await setCandidatePassword(result.candidateId, workspace.id, input.newPassword);
  await revokeOtherPortalSessions(result.candidateId);
  await establishPortalSession(result.candidateId, workspace.id, await userAgent());
  await auditPortalEvent({
    workspaceId: workspace.id,
    candidateId: result.candidateId,
    email: cand?.email,
    action: "portal.password_reset",
    metadata: { via: "reset_link" },
    severity: "warning",
  });
  return { ok: true, redirectTo: "/portal/dashboard" };
}

/** Email reset link. Always answers the same way so it cannot probe accounts. */
export async function requestPortalPasswordResetEmailAction(input: {
  email: string;
}): Promise<PortalAuthResult> {
  const t = await getTranslations("server.portal.auth");
  const done: PortalAuthResult = {
    ok: true,
    message: t("resetEmailSent"),
  };
  const parsed = emailSchema.safeParse(input.email);
  if (!parsed.success) return { ok: false, error: t("enterValidEmail") };
  const workspace = await requireWorkspace();
  if (!workspace) return { ok: false, error: t("portalUnavailable") };
  const methods = await getPortalAuthMethods(workspace.id);
  if (!methods.password) return done;
  const sender = await getWorkspaceEmailSender(workspace.id).catch(() => null);
  if (!sender) {
    return {
      ok: false,
      error: t("emailNotSetUp"),
    };
  }
  const origin = await currentOriginHash();
  if (
    !(await passesPortalRateLimit(
      `resetmail:${workspace.id}:${emailKey(parsed.data)}`,
      [{ limit: 3, windowMs: 60 * 60_000 }],
    )) ||
    !(await passesPortalRateLimit(`resetmailip:${workspace.id}:${origin}`, [
      { limit: 10, windowMs: 60 * 60_000 },
    ]))
  ) {
    return done;
  }
  try {
    const candidate = await findActiveCandidateByEmail(workspace.id, parsed.data);
    if (!candidate) return done;
    const { code } = await issueOneTimeCode({
      candidateId: candidate.id,
      workspaceId: workspace.id,
      kind: "reset",
    });
    const url = `${getTryJobsPublicOrigin()}/portal/reset?code=${encodeURIComponent(code)}`;
    await sender.send({
      to: candidate.email,
      subject: portalPasswordResetSubject(candidate.preferredEmailLocale),
      react: createElement(PortalPasswordResetEmail, {
        candidateName: candidate.firstName,
        loginUrl: url,
        locale: candidate.preferredEmailLocale,
      }),
    });
    await auditPortalEvent({
      workspaceId: workspace.id,
      candidateId: candidate.id,
      email: candidate.email,
      action: "portal.reset_requested",
      metadata: { via: "email" },
    });
  } catch (err) {
    log.error(err, "requestPortalPasswordResetEmailAction failed");
  }
  return done;
}

// ---------------------------------------------------------------------------
// Signed-in security settings
// ---------------------------------------------------------------------------

export async function changePortalPasswordAction(input: {
  currentPassword?: string;
  newPassword: string;
}): Promise<PortalAuthResult> {
  const t = await getTranslations("server.portal.auth");
  const current = await currentSession();
  if (!current) return { ok: false, error: t("signInAgain") };
  const { session, rawToken } = current;
  const methods = await getPortalAuthMethods(session.workspaceId);
  if (!methods.password) {
    return { ok: false, error: t("passwordSignInOff") };
  }
  if (
    !(await passesPortalRateLimit(`chg:${session.candidateId}`, [
      { limit: 10, windowMs: 15 * 60_000 },
    ]))
  ) {
    return { ok: false, error: t("tooManyAttempts") };
  }
  const policy = validatePasswordPolicy(input.newPassword, { email: session.email });
  if (!policy.ok) return { ok: false, error: policyMessage(t, policy.code) };

  const existing = await hasCandidatePassword(session.candidateId);
  if (existing) {
    if (
      !input.currentPassword ||
      !(await verifyCandidatePassword(session.candidateId, input.currentPassword))
    ) {
      return { ok: false, error: t("currentPasswordIncorrect") };
    }
  }
  await setCandidatePassword(session.candidateId, session.workspaceId, input.newPassword);
  await revokeOtherPortalSessions(session.candidateId, rawToken);
  let recoveryCodes: string[] | undefined;
  if (!existing) {
    recoveryCodes = await regenerateRecoveryCodes(session.candidateId, session.workspaceId);
  }
  await auditPortalEvent({
    workspaceId: session.workspaceId,
    candidateId: session.candidateId,
    email: session.email,
    action: existing ? "portal.password_changed" : "portal.password_set",
  });
  return { ok: true, recoveryCodes, message: t("passwordUpdatedOtherDevices") };
}

export async function regeneratePortalRecoveryCodesAction(input: {
  password: string;
}): Promise<PortalAuthResult> {
  const t = await getTranslations("server.portal.auth");
  const current = await currentSession();
  if (!current) return { ok: false, error: t("signInAgain") };
  const { session } = current;
  if (!(await hasCandidatePassword(session.candidateId))) {
    return { ok: false, error: t("setPasswordFirst") };
  }
  if (
    !(await passesPortalRateLimit(`recgen:${session.candidateId}`, [
      { limit: 5, windowMs: 15 * 60_000 },
    ]))
  ) {
    return { ok: false, error: t("tooManyAttempts") };
  }
  if (!(await verifyCandidatePassword(session.candidateId, input.password))) {
    return { ok: false, error: t("passwordIncorrect") };
  }
  const recoveryCodes = await regenerateRecoveryCodes(
    session.candidateId,
    session.workspaceId,
  );
  await auditPortalEvent({
    workspaceId: session.workspaceId,
    candidateId: session.candidateId,
    email: session.email,
    action: "portal.recovery_codes_regenerated",
  });
  return { ok: true, recoveryCodes };
}
