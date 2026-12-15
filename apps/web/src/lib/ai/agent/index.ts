import "server-only";

import { buildReadTools, type TryJobsToolContext } from "./tools";
import { buildUiTools } from "./ui-blocks";
import { buildWriteTools } from "./write-tools";

/**
 * The full TryJobs AI tool set: workspace-scoped read tools (execute server-side)
 * merged with write tools (confirmed client-side, routed through
 * confirmAgentWriteAction).
 */
export function buildTryJobsTools(ctx: TryJobsToolContext) {
  return {
    ...buildReadTools(ctx),
    ...buildWriteTools(ctx.permissions),
    ...buildUiTools(),
  };
}

export type { TryJobsToolContext };
