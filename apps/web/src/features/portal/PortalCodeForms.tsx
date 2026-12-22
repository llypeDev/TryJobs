"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { useTranslations } from "next-intl";

import {
  completePortalSignupAction,
  redeemPortalAccessCodeAction,
  resetPortalPasswordAction,
} from "@/features/portal/auth-actions";
import {
  PortalField,
  PortalFormError,
  RecoveryCodesPanel,
  portalInputClass,
  portalLinkButtonClass,
  portalPrimaryButtonClass,
} from "@/features/portal/portal-form-ui";
import { cn } from "@/lib/utils";

/**
 * The link only pre-fills the code: redeeming happens on an explicit click, so
 * mail scanners and link previews cannot burn a one-time code.
 */
export function AccessCodeForm({ initialCode }: { initialCode: string }) {
  const router = useRouter();
  const t = useTranslations("features.portal.PortalCodeForms");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "");
    setError(null);
    start(async () => {
      const r = await redeemPortalAccessCodeAction({ code });
      if (!r.ok) return setError(r.error);
      router.push((r.redirectTo ?? "/portal/dashboard") as Route);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4" aria-busy={pending}>
      <PortalFormError message={error} />
      <PortalField label={t("accessCode")}>
        {(p) => (
          <input {...p} name="code" required defaultValue={initialCode} autoComplete="off" spellCheck={false} className={cn(portalInputClass, "font-mono")} />
        )}
      </PortalField>
      <button type="submit" disabled={pending} className={portalPrimaryButtonClass}>
        {pending ? t("checking") : t("openPortal")}
      </button>
      <p className="text-center">
        <a href="/portal/login" className={portalLinkButtonClass}>
          {t("backToSignIn")}
        </a>
      </p>
    </form>
  );
}

export function ResetPasswordForm({ code }: { code: string }) {
  const router = useRouter();
  const t = useTranslations("features.portal.PortalCodeForms");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const password = String(data.get("password") ?? "");
    if (password !== String(data.get("confirm") ?? "")) {
      return setError(t("passwordsDoNotMatch"));
    }
    setError(null);
    start(async () => {
      const r = await resetPortalPasswordAction({ code, newPassword: password });
      if (!r.ok) return setError(r.error);
      router.push((r.redirectTo ?? "/portal/dashboard") as Route);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4" aria-busy={pending}>
      <PortalFormError message={error} />
      <PortalField label={t("newPassword")} hint={t("passwordHint")}>
        {(p) => <input {...p} name="password" type="password" required minLength={10} autoComplete="new-password" className={portalInputClass} />}
      </PortalField>
      <PortalField label={t("confirmPassword")}>
        {(p) => <input {...p} name="confirm" type="password" required minLength={10} autoComplete="new-password" className={portalInputClass} />}
      </PortalField>
      <button type="submit" disabled={pending} className={portalPrimaryButtonClass}>
        {pending ? t("saving") : t("setPasswordAndSignIn")}
      </button>
    </form>
  );
}

export type SignupPanelView = {
  title: string;
  description: string;
  /** Null when the link cannot be used; the description then says why. */
  form: { needsName: boolean } | null;
  backToLogin: string;
};

/**
 * Last step of creating an account. The emailed link only opens this panel:
 * the single-use token is spent when the candidate submits the form, so mail
 * scanners and link previews cannot burn it.
 */
export function SignupPanel({
  token,
  next,
  view,
}: {
  token: string;
  /** Portal page to open once the account exists; the server checks it. */
  next?: string;
  view: SignupPanelView;
}) {
  const router = useRouter();
  const t = useTranslations("features.portal.PortalCodeForms");
  // Signing in refreshes this page, and by then the link is spent: fresh props
  // would replace the recovery codes with "this link was already used". Keep
  // showing what the link opened.
  const [{ title, description, form, backToLogin }] = useState(view);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ codes: string[]; redirectTo: string } | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const value = (name: string) => String(data.get(name) ?? "");
    const password = value("password");
    if (password !== value("confirm")) {
      return setError(t("passwordsDoNotMatch"));
    }
    setError(null);
    start(async () => {
      const r = await completePortalSignupAction({
        token,
        password,
        firstName: value("firstName"),
        lastName: value("lastName"),
        next,
      });
      if (!r.ok) return setError(r.error);
      const redirectTo = r.redirectTo ?? "/portal/dashboard";
      if (r.recoveryCodes?.length) {
        // Shown once: the candidate saves them before moving on.
        setDone({ codes: r.recoveryCodes, redirectTo });
        return;
      }
      router.push(redirectTo as Route);
    });
  }

  if (done) {
    return (
      <RecoveryCodesPanel
        codes={done.codes}
        onDone={() => router.push(done.redirectTo as Route)}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        <p role={form ? undefined : "alert"} className="mt-1.5 text-sm text-muted-foreground">
          {description}
        </p>
      </div>
      {form ? (
        <form onSubmit={submit} className="space-y-4" aria-busy={pending}>
          <PortalFormError message={error} />
          {form.needsName ? (
            <>
              <PortalField label={t("firstName")}>
                {(p) => <input {...p} name="firstName" required maxLength={80} autoComplete="given-name" className={portalInputClass} />}
              </PortalField>
              <PortalField label={t("lastName")}>
                {(p) => <input {...p} name="lastName" maxLength={80} autoComplete="family-name" className={portalInputClass} />}
              </PortalField>
            </>
          ) : null}
          <PortalField label={t("password")} hint={t("passwordHint")}>
            {(p) => <input {...p} name="password" type="password" required minLength={10} autoComplete="new-password" className={portalInputClass} />}
          </PortalField>
          <PortalField label={t("confirmPasswordPlain")}>
            {(p) => <input {...p} name="confirm" type="password" required minLength={10} autoComplete="new-password" className={portalInputClass} />}
          </PortalField>
          <button type="submit" disabled={pending} className={portalPrimaryButtonClass}>
            {pending
              ? form.needsName
                ? t("creating")
                : t("saving")
              : form.needsName
                ? t("createAccountAndSignIn")
                : t("setPasswordAndSignIn")}
          </button>
        </form>
      ) : (
        <a href="/portal/login" className={portalLinkButtonClass}>
          {backToLogin}
        </a>
      )}
    </div>
  );
}
