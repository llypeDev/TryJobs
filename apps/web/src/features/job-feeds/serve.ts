import "server-only";

import { createHash } from "node:crypto";

import { clientIp, enforceRateLimit, rateLimitResultFromError } from "@/server/api/ratelimit";
import { getPublicWorkspaceSlug } from "@/lib/public-workspace";

import { feedReaderName, jobBoardFromFeedFile } from "@/features/job-boards/catalog";
import { getJobBoardSettings, jobBoardApplyContext, recordJobBoardRead } from "@/features/job-boards/data";

import { buildJobFeed, feedSourceParam } from "./build";
import { loadJobFeed } from "./data";

/** Job sites poll feeds; 15 minutes keeps them fresh without hammering TryJobs. */
const FEED_MAX_AGE_SECONDS = 900;
const FEED_RATE_LIMIT = { limit: 60, windowMs: 60_000 };

function notFound(): Response {
  return new Response("Not found\n", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/**
 * Serve one XML job feed: `jobs.xml` (generic) or a job board's own file
 * (`linkedin.xml`, `jooble.xml`…). `workspaceSlug` is null for the workspace
 * served at the site root. Answers 404 when the workspace or the file is
 * unknown or that feed is off, so a disabled feed looks the same as one that
 * never existed.
 */
export async function serveJobFeed(
  request: Request,
  file: string,
  workspaceSlug: string | null,
): Promise<Response> {
  const board = jobBoardFromFeedFile(file);
  if (!board && file !== "jobs.xml") return notFound();
  try {
    await enforceRateLimit(`public:job-feed:${clientIp(request)}`, FEED_RATE_LIMIT);
  } catch (error) {
    const limit = rateLimitResultFromError(error);
    if (!limit) throw error;
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return new Response("Rate limit exceeded\n", {
      status: 429,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": String(retryAfter) },
    });
  }

  const slug = workspaceSlug ?? (await getPublicWorkspaceSlug());
  if (!slug) return notFound();
  const feed = await loadJobFeed(slug);
  if (!feed) return notFound();

  let body: string;
  if (board) {
    const settings = (await getJobBoardSettings(feed.workspace.id))[board.id];
    if (!settings.enabled) return notFound();
    // A board's applications are always attributed to it.
    body = buildJobFeed(board.format, feed.jobs, {
      ...feed.context,
      contactEmail: settings.contactEmail,
      linkedinCompanyId: settings.companyId,
      apply: jobBoardApplyContext(board, settings, feed.workspace.slug),
      utmSource: board.id,
      now: new Date(),
    });
    const reader = feedReaderName(request.headers);
    if (reader) await recordJobBoardRead(feed.workspace.id, board.id, settings, reader);
  } else {
    if (!feed.settings.enabled) return notFound();
    // The generic feed takes an optional `?source=`, so each site it is given
    // to can get its own tagged URLs.
    body = buildJobFeed("generic", feed.jobs, {
      ...feed.context,
      utmSource: feedSourceParam(new URL(request.url).searchParams.get("source")),
      now: new Date(),
    });
  }

  // The ETag ignores the build time, which changes on every request.
  const etag = `"${createHash("sha256")
    .update(body.replace(/<lastBuildDate>.*?<\/lastBuildDate>/i, ""))
    .digest("base64url")
    .slice(0, 27)}"`;
  const headers: Record<string, string> = {
    "Content-Type": "application/xml; charset=utf-8",
    "Cache-Control": `public, max-age=${FEED_MAX_AGE_SECONDS}`,
    ETag: etag,
    "X-Robots-Tag": "noindex",
  };
  if (feed.lastModified) headers["Last-Modified"] = feed.lastModified.toUTCString();
  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(body, { status: 200, headers });
}
