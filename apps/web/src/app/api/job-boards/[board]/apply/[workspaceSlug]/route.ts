import { handleBoardApplyPost } from "@/features/job-boards/apply/http";
import { withApi } from "@/server/api/respond";

export const runtime = "nodejs";
export const maxDuration = 60;

type Context = { params: Promise<{ board: string; workspaceSlug: string }> };

/**
 * POST /api/job-boards/{board}/apply/{workspaceSlug}: an application made on a
 * job site (Indeed Apply, Talent Apply). The address goes out in that site's
 * feed. Indeed's requests are signed; see the handler for the statuses.
 */
export const POST = withApi(async (request, context) => {
  const { board, workspaceSlug } = await (context as Context).params;
  return handleBoardApplyPost(request, board, workspaceSlug);
});
