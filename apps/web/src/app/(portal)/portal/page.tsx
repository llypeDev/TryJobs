import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Route } from "next";

import { attributionQuery } from "@/lib/application-attribution";
import { PORTAL_SESSION_COOKIE, resolvePortalSession } from "@/lib/portal-auth";
import { toQueryString } from "@/lib/public-board-urls";

export const dynamic = "force-dynamic";

type PortalPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function PortalPage({ searchParams }: PortalPageProps) {
  // The career site links here with where the candidate came from. Keep it, so
  // applying from the portal still records it.
  const carry = attributionQuery(new URLSearchParams(toQueryString(await searchParams)), null, null);
  const home = `/portal/dashboard${carry}`;
  const cookieStore = await cookies();
  const token = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  if (token) {
    const session = await resolvePortalSession(token);
    if (session) redirect(home as Route);
  }
  redirect((carry ? `/portal/login?next=${encodeURIComponent(home)}` : "/portal/login") as Route);
}
