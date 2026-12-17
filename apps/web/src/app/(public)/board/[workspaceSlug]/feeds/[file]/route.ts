import { serveJobFeed } from "@/features/job-feeds/serve";

export const runtime = "nodejs";
// Reads the database on every request; never prerender at build time.
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ workspaceSlug: string; file: string }> };

/** GET /board/<slug>/feeds/<site>.xml: an XML job feed of one workspace. */
export async function GET(request: Request, context: Context) {
  const { workspaceSlug, file } = await context.params;
  return serveJobFeed(request, file, workspaceSlug);
}
