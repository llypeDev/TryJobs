"use client";

import { useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";

import { attributionQuery } from "@/lib/application-attribution";

// Neither value changes while the page is open.
const noopSubscribe = () => () => {};
const readReferrer = () => document.referrer;
const readHost = () => window.location.host;
const onServer = () => "";

/**
 * The query string (`?utm_source=…`, or `""`) every link of the career site
 * appends, so an application keeps where the candidate came from however many
 * pages they open before applying. The page address is known on the server, so
 * the links carry a job site's tag before any script runs. The referrer only
 * exists in the browser and joins after the page loads.
 */
export function useAttributionCarry(): string {
  const params = useSearchParams();
  const referrer = useSyncExternalStore(noopSubscribe, readReferrer, onServer);
  const siteHost = useSyncExternalStore(noopSubscribe, readHost, onServer);
  return attributionQuery(params ?? new URLSearchParams(), referrer || null, siteHost || null);
}

/**
 * The same for the candidate portal, from the page address only: after signing
 * in with Google or LinkedIn the referrer is the sign-in page, not where the
 * candidate found the job.
 */
export function usePortalAttributionCarry(): string {
  return attributionQuery(useSearchParams() ?? new URLSearchParams(), null, null);
}
