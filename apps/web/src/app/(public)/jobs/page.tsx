import type { Route } from "next";
import { redirect } from "next/navigation";

import { toQueryString } from "@/lib/public-board-urls";

export const dynamic = "force-dynamic";

type JobsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// The root page owns the "no workspace yet" case (it redirects to /setup). The
// query goes along: it may say where the candidate came from.
export default async function JobsPage({ searchParams }: JobsPageProps) {
  redirect(`/${toQueryString(await searchParams)}` as Route);
}
