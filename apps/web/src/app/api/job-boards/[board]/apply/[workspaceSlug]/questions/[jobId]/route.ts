import { handleBoardApplyQuestions } from "@/features/job-boards/apply/http";
import { withApi } from "@/server/api/respond";

export const runtime = "nodejs";
// Reads the database on every request; never prerender at build time.
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ board: string; workspaceSlug: string; jobId: string }> };

/**
 * GET /api/job-boards/{board}/apply/{workspaceSlug}/questions/{jobId}: the
 * form a job site shows when candidates apply there, in that site's JSON.
 */
export const GET = withApi(async (request, context) => {
  const { board, workspaceSlug, jobId } = await (context as Context).params;
  return handleBoardApplyQuestions(request, board, workspaceSlug, jobId);
});
