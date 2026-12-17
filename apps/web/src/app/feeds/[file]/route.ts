import { serveJobFeed } from "@/features/job-feeds/serve";

export const runtime = "nodejs";
// Reads the database on every request; never prerender at build time.
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ file: string }> };

/** GET /feeds/jobs.xml, /feeds/linkedin.xml, /feeds/jooble.xml…: an XML job feed of the workspace served at the site root. */
export async function GET(request: Request, context: Context) {
  const { file } = await context.params;
  return serveJobFeed(request, file, null);
}
