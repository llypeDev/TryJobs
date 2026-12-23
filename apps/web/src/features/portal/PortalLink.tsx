"use client";

import Link from "next/link";
import type { Route } from "next";
import type { ComponentProps } from "react";

import { usePortalAttributionCarry } from "@/features/applications/use-attribution-carry";

/**
 * A link on the way to applying from the portal. It keeps where the candidate
 * came from, so the application still records it.
 */
export function PortalLink({
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const carry = usePortalAttributionCarry();
  return <Link href={`${href}${carry}` as Route} {...props} />;
}
