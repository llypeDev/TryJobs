import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";

import { assertNotDemo } from "@/features/demo/assert-not-demo";
import { loadAccessChange, planLoadAccess, reviewOf } from "@/features/org-chart/access";
import { planOrgSnapshot } from "@/features/org-chart/snapshot";
import { importOrgSnapshot } from "@/features/org-chart/sync";
import { getWorkspaceContextOrNull } from "@/features/workspaces/context";
import { isUnrestrictedScope } from "@/features/search/scope";
import { getRolePolicy } from "@/features/workspaces/permissions-server";
import { extractRequestMeta, logAuditEvent } from "@/lib/audit-log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A load of a few hundred thousand people stays well under this. */
const MAX_BODY_BYTES = 64 * 1024 * 1024;

const refuse = (code: string, status: number, detail?: string) =>
  NextResponse.json({ error: { code, ...(detail ? { detail } : {}) } }, { status });

/**
 * Load the org chart from a JSON document (see `features/org-chart/snapshot.ts`
 * for the format). A route rather than a server action because a company-sized
 * load is larger than a server action accepts. Replaces the whole chart, so it
 * needs `members:edit`. The chart also decides what a role with `unit` job
 * access can see, so a caller whose own access is limited cannot load one.
 *
 * `?check=1` loads nothing and answers what the load would do to accounts.
 * `?access=1` does that too: suspends who left and restores who is back.
 */
export async function POST(request: NextRequest) {
  const context = await getWorkspaceContextOrNull();
  if (!context) return refuse("unauthorized", 401);
  const policy = await getRolePolicy(context.organization.id, context.roleKey);
  if (!policy.permissions.includes("members:edit") || !isUnrestrictedScope(policy.scope)) {
    return refuse("forbidden", 403);
  }
  try {
    assertNotDemo();
  } catch {
    return refuse("demo", 403);
  }
  // A JSON content type cannot be sent cross-site without a preflight, which
  // keeps this session-authenticated write out of reach of a form on another site.
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return refuse("invalid_json", 415);
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return refuse("too_large", 413);
  }

  let payload: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return refuse("too_large", 413);
    payload = JSON.parse(text);
  } catch {
    return refuse("invalid_json", 400);
  }

  const planned = planOrgSnapshot(payload);
  if (!planned.ok) {
    const { error } = planned;
    return refuse(error.code, 422, "detail" in error ? error.detail : undefined);
  }

  const query = request.nextUrl.searchParams;
  if (query.get("check") === "1") {
    return NextResponse.json({ review: reviewOf(await planLoadAccess(context, planned.plan)) });
  }
  const accounts =
    query.get("access") === "1"
      ? loadAccessChange(context, await planLoadAccess(context, planned.plan))
      : null;

  const summary = await importOrgSnapshot({
    workspaceId: context.organization.id,
    actorId: context.user.id,
    plan: planned.plan,
    access: accounts?.apply,
  });
  await accounts?.record();

  await logAuditEvent({
    workspaceId: context.organization.id,
    actorId: context.user.id,
    actorEmail: context.user.email,
    action: "org_chart.imported",
    resourceType: "org_chart",
    metadata: {
      source: planned.plan.source,
      units: summary.units,
      people: summary.people,
      warnings: summary.warnings,
      membersLinked: summary.membersLinked ?? 0,
      ...(summary.access ? { access: summary.access } : {}),
    },
    ...extractRequestMeta(request),
  });
  revalidatePath("/dashboard/org-chart");
  if (accounts) revalidatePath("/settings/members");
  return NextResponse.json({ summary });
}
