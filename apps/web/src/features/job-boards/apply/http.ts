import "server-only";

import { NextResponse } from "next/server";

import { ApiError } from "@tryjobs/api";

import { enforceApplyThrottles } from "@/features/applications/throttle";
import { readBodyBytes } from "@/server/api/body";
import { clientIp, enforceRateLimit } from "@/server/api/ratelimit";
import { apiError, apiOk } from "@/server/api/respond";

import { getJobBoard, jobBoardApplyReady, type JobBoardApplyKind, type JobBoardDefinition } from "../catalog";
import { getJobBoardApplySecret, getJobBoardSettings } from "../data";
import { parseIndeedApplication, parseTalentApplication } from "./payload";
import { boardApplyQuestionsDocument } from "./questions";
import { getBoardApplyJob, getBoardApplyWorkspace, receiveBoardApplication, type BoardApplyOutcome } from "./receive";
import { verifyIndeedSignature } from "./signature";

/**
 * A resume may be 10 MB, which Base64 turns into about 13.4 MB; the rest of an
 * application is small. Indeed caps an application at 15 MB.
 */
const MAX_APPLICATION_BYTES = 16 * 1024 * 1024;
const APPLY_RATE_LIMIT = { limit: 120, windowMs: 60_000 };
const QUESTIONS_RATE_LIMIT = { limit: 120, windowMs: 60_000 };
/** Sites cache a questions address themselves; the address changes when the form does. */
const QUESTIONS_MAX_AGE_SECONDS = 300;

/**
 * The job site and workspace an "apply on the site" address is for. A site
 * that is off, has no such option or lacks its credentials answers like an
 * address that never existed.
 */
async function resolveBoardApply(boardId: string, workspaceSlug: string) {
  const board = getJobBoard(boardId);
  if (!board?.apply) throw ApiError.notFound();
  const workspace = await getBoardApplyWorkspace(workspaceSlug);
  if (!workspace) throw ApiError.notFound();
  const settings = (await getJobBoardSettings(workspace.id))[board.id];
  if (!jobBoardApplyReady(board, settings)) throw ApiError.notFound();
  return { board: board as JobBoardDefinition & { apply: JobBoardApplyKind }, workspace };
}

/**
 * The status each site documents for what became of an application.
 *
 * Indeed (docs.indeed.com/indeed-apply/application-delivery): 2XX received,
 * 404 unknown job, 409 duplicate (not sent again), 410 job closed (Indeed stops
 * listing it), 422 cannot be processed; anything else is sent again later.
 * Talent.com documents no statuses, and its address is not signed, so a
 * duplicate reads as received there: the answer must not tell a stranger which
 * email addresses have applied.
 */
function outcomeResponse(kind: JobBoardApplyKind, outcome: BoardApplyOutcome): NextResponse {
  switch (outcome.status) {
    case "created":
      return apiOk({ received: true });
    case "duplicate":
      return kind === "indeed"
        ? apiError("conflict", "This candidate already applied to this job.")
        : apiOk({ received: true });
    case "jobNotFound":
      return apiError("not_found", "Job not found.");
    case "jobClosed":
      return apiError("gone", "This job no longer takes applications.");
    case "retry":
      return apiError("internal", "Try again shortly.", { status: 503 });
    case "rejected":
      return apiError(
        "unprocessable",
        outcome.reason === "consentRequired"
          ? "The candidate must agree to the privacy text of this company."
          : outcome.reason === "resumeRequired"
            ? "This job requires a resume in a supported format."
            : "This job cannot take applications yet.",
      );
  }
}

/** POST from a job site with one application made on it. */
export async function handleBoardApplyPost(
  request: Request,
  boardId: string,
  workspaceSlug: string,
): Promise<NextResponse> {
  const remoteIp = clientIp(request);
  await enforceRateLimit(`public:job-board-apply:${remoteIp}`, APPLY_RATE_LIMIT);
  const { board, workspace } = await resolveBoardApply(boardId, workspaceSlug);

  // An unsigned request never gets its body read: it can be 16 MB.
  const signature = request.headers.get("x-indeed-signature");
  if (board.apply === "indeed" && !signature) throw ApiError.unauthorized("Missing or invalid signature.");

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_APPLICATION_BYTES) {
    return apiError("bad_request", "Application is too large.", { status: 413 });
  }
  const raw = await readBodyBytes(request, MAX_APPLICATION_BYTES);
  if (!raw || raw.byteLength === 0) throw ApiError.badRequest("Expected a JSON body.");

  if (board.apply === "indeed") {
    // Before the body is read as JSON: the signature covers the bytes as sent.
    const secret = await getJobBoardApplySecret(workspace.id, board.id);
    if (!secret || !verifyIndeedSignature(raw, signature, secret)) {
      throw ApiError.unauthorized("Missing or invalid signature.");
    }
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw.toString("utf8"));
  } catch {
    throw ApiError.badRequest("Expected a JSON body.");
  }
  const parsed = board.apply === "indeed" ? parseIndeedApplication(payload) : parseTalentApplication(payload);
  if (!parsed.ok) {
    throw ApiError.badRequest(
      parsed.missing === "job"
        ? "The application names no job."
        : parsed.missing === "name"
          ? "The application has no applicant name."
          : "The application has no valid applicant email.",
    );
  }

  const job = await getBoardApplyJob(workspace.id, parsed.application.jobId);
  if (!job) return outcomeResponse(board.apply, { status: "jobNotFound" });

  if (board.apply === "talent") {
    // Not signed, so the limits of the anonymous apply form apply: a few
    // applications an hour per email address, and a cap per job.
    await enforceApplyThrottles(workspace.id, job.slug, parsed.application.email);
  }

  const outcome = await receiveBoardApplication({
    workspace,
    board: board.id,
    job,
    application: parsed.application,
    requestIp: remoteIp,
  });
  return outcomeResponse(board.apply, outcome);
}

/** GET from a job site: the form (privacy text and questions) it shows for one job. */
export async function handleBoardApplyQuestions(
  request: Request,
  boardId: string,
  workspaceSlug: string,
  jobId: string,
): Promise<NextResponse> {
  await enforceRateLimit(`public:job-board-questions:${clientIp(request)}`, QUESTIONS_RATE_LIMIT);
  const { board, workspace } = await resolveBoardApply(boardId, workspaceSlug);
  const job = await getBoardApplyJob(workspace.id, jobId);
  if (!job?.open) throw ApiError.notFound();
  // The bare document each site reads, not the API envelope.
  return NextResponse.json(boardApplyQuestionsDocument(board.apply, job.form, workspace.privacy), {
    headers: { "Cache-Control": `public, max-age=${QUESTIONS_MAX_AGE_SECONDS}`, "X-Robots-Tag": "noindex" },
  });
}
