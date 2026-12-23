import Link from "next/link";
import type { Route } from "next";
import type { ReactNode } from "react";

import { internalPath } from "@/lib/safe-redirect";

/**
 * A link in the text of an assistant's answer. Pages of TryJobs (candidate and
 * job profiles) use the router and stay styled as inline chips; anything else
 * opens in a new tab.
 */
export function AnswerLink({ href, children }: { href?: string; children?: ReactNode }) {
  const path = internalPath(href);
  if (path) {
    return (
      <Link
        href={path as Route}
        className="font-medium text-primary underline decoration-primary/30 underline-offset-2 transition-colors hover:decoration-primary"
      >
        {children}
      </Link>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-primary underline decoration-primary/30 underline-offset-2 hover:decoration-primary"
    >
      {children}
    </a>
  );
}
