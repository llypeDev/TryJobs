import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { SignupPanel } from "@/features/portal/PortalCodeForms";
import { getSinglePortalWorkspace, peekSignupToken } from "@/lib/portal-auth";
import { getPortalAuthMethods } from "@/lib/portal-auth-methods";
import { resolvePortalSignupEmail } from "@/lib/portal-credentials";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.portalSignup.page");
  return {
    title: t("metadataTitle"),
    // Keep one-time tokens out of referrers and search indexes.
    referrer: "no-referrer",
    robots: { index: false, follow: false },
  };
}

type SignupState =
  | { kind: "unavailable" }
  | { kind: "invalid" }
  | { kind: "registered"; email: string }
  | { kind: "form"; email: string; needsName: boolean };

/**
 * Opening the link only reads the token, which proves the visitor owns the
 * address; it is spent when the form below is submitted.
 */
async function resolveSignupState(token: string): Promise<SignupState> {
  const workspace = await getSinglePortalWorkspace();
  if (!workspace) return { kind: "unavailable" };
  const methods = await getPortalAuthMethods(workspace.id);
  if (!methods.signup) return { kind: "unavailable" };
  const pending = token ? await peekSignupToken(token) : null;
  if (!pending || pending.workspaceId !== workspace.id) return { kind: "invalid" };
  const target = await resolvePortalSignupEmail(workspace.id, pending.email);
  if (target.status === "removed") return { kind: "invalid" };
  if (target.status === "existing" && target.hasPassword) {
    return { kind: "registered", email: pending.email };
  }
  return {
    kind: "form",
    email: pending.email,
    needsName: target.status === "new",
  };
}

export default async function PortalSignupPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[]; next?: string | string[] }>;
}) {
  const t = await getTranslations("pages.portalSignup.page");
  const params = await searchParams;
  const token = Array.isArray(params.token)
    ? (params.token[0] ?? "")
    : (params.token ?? "");
  const state = await resolveSignupState(token);

  const title =
    state.kind === "form" && !state.needsName ? t("titleExisting") : t("title");
  const description =
    state.kind === "form"
      ? state.needsName
        ? t("description", { email: state.email })
        : t("descriptionExisting", { email: state.email })
      : state.kind === "registered"
        ? t("alreadyHasAccount", { email: state.email })
        : state.kind === "invalid"
          ? t("invalidLink")
          : t("unavailable");

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 py-12">
      <div className="w-full max-w-sm">
        <SignupPanel
          token={token}
          next={typeof params.next === "string" ? params.next : undefined}
          view={{
            title,
            description,
            form: state.kind === "form" ? { needsName: state.needsName } : null,
            backToLogin: t("backToLogin"),
          }}
        />
      </div>
    </main>
  );
}
