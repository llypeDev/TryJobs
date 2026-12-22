import "server-only";

import { and, eq, inArray, not } from "drizzle-orm";

import { applications, candidates, db, jobs, offers } from "@tryjobs/db";

import {
  candidateScopeSql,
  isUnrestrictedScope,
  namesHiddenJobSql,
  jobScopeSql,
  type WorkspaceSearchActor,
} from "@/features/search/scope";

export type DocumentAssociationTarget = {
  targetType: string;
  targetId: string | null;
};

function targetKey(target: DocumentAssociationTarget): string {
  return `${target.targetType}:${target.targetId ?? ""}`;
}

/**
 * Resolves which document association targets the actor may see. A target is
 * visible when the record it points at sits inside the actor's scope, judged by
 * the same predicates the candidate and job lists use. Workspace-level
 * associations have no record and are always visible. An actor with access to
 * every job sees every target but the ones about a confidential job hidden from
 * them.
 */
export async function visibleAssociationTargets(
  actor: WorkspaceSearchActor,
  targets: DocumentAssociationTarget[],
): Promise<Set<string>> {
  const visible = new Set<string>();
  if (isUnrestrictedScope(actor.scope)) {
    const hidden = await hiddenAssociationTargets(actor, targets);
    for (const target of targets) {
      if (!hidden.has(targetKey(target))) visible.add(targetKey(target));
    }
    return visible;
  }

  const idsByType = new Map<string, Set<string>>();
  for (const target of targets) {
    if (!target.targetId || target.targetType === "workspace") continue;
    const ids = idsByType.get(target.targetType) ?? new Set<string>();
    ids.add(target.targetId);
    idsByType.set(target.targetType, ids);
  }

  const idsFor = (type: string) => [...(idsByType.get(type) ?? [])];

  if (idsByType.has("candidate")) {
    const rows = await db
      .select({ id: candidates.id })
      .from(candidates)
      .where(
        and(
          eq(candidates.workspaceId, actor.workspaceId),
          inArray(candidates.id, idsFor("candidate")),
          candidateScopeSql(actor, candidates.id),
        ),
      );
    for (const row of rows) visible.add(targetKey({ targetType: "candidate", targetId: row.id }));
  }

  if (idsByType.has("job")) {
    const rows = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        and(
          eq(jobs.workspaceId, actor.workspaceId),
          inArray(jobs.id, idsFor("job")),
          jobScopeSql(actor),
        ),
      );
    for (const row of rows) visible.add(targetKey({ targetType: "job", targetId: row.id }));
  }

  if (idsByType.has("application")) {
    const rows = await db
      .select({ id: applications.id })
      .from(applications)
      .innerJoin(jobs, eq(jobs.id, applications.jobId))
      .where(
        and(
          eq(applications.workspaceId, actor.workspaceId),
          eq(jobs.workspaceId, actor.workspaceId),
          inArray(applications.id, idsFor("application")),
          jobScopeSql(actor),
        ),
      );
    for (const row of rows) visible.add(targetKey({ targetType: "application", targetId: row.id }));
  }

  if (idsByType.has("offer")) {
    const rows = await db
      .select({ id: offers.id })
      .from(offers)
      .innerJoin(jobs, eq(jobs.id, offers.jobId))
      .where(
        and(
          eq(offers.workspaceId, actor.workspaceId),
          eq(jobs.workspaceId, actor.workspaceId),
          inArray(offers.id, idsFor("offer")),
          jobScopeSql(actor),
        ),
      );
    for (const row of rows) visible.add(targetKey({ targetType: "offer", targetId: row.id }));
  }

  return visible;
}

/** The targets that belong to a confidential job hidden from the actor. */
async function hiddenAssociationTargets(
  actor: WorkspaceSearchActor,
  targets: DocumentAssociationTarget[],
): Promise<Set<string>> {
  const idsFor = (type: DocumentAssociationTarget["targetType"]) => [
    ...new Set(
      targets.flatMap((target) =>
        target.targetType === type && target.targetId ? [target.targetId] : [],
      ),
    ),
  ];
  const [candidateIds, jobIds, applicationIds, offerIds] = [
    idsFor("candidate"),
    idsFor("job"),
    idsFor("application"),
    idsFor("offer"),
  ];
  const [candidateRows, jobRows, applicationRows, offerRows] = await Promise.all([
    candidateIds.length > 0
      ? db
          .select({ id: candidates.id })
          .from(candidates)
          .where(
            and(inArray(candidates.id, candidateIds), not(candidateScopeSql(actor, candidates.id))),
          )
      : [],
    jobIds.length > 0
      ? db
          .select({ id: jobs.id })
          .from(jobs)
          .where(and(inArray(jobs.id, jobIds), namesHiddenJobSql(actor, jobs.id)))
      : [],
    applicationIds.length > 0
      ? db
          .select({ id: applications.id })
          .from(applications)
          .where(
            and(
              inArray(applications.id, applicationIds),
              namesHiddenJobSql(actor, applications.jobId),
            ),
          )
      : [],
    offerIds.length > 0
      ? db
          .select({ id: offers.id })
          .from(offers)
          .where(and(inArray(offers.id, offerIds), namesHiddenJobSql(actor, offers.jobId)))
      : [],
  ]);
  return new Set([
    ...candidateRows.map((row) => targetKey({ targetType: "candidate", targetId: row.id })),
    ...jobRows.map((row) => targetKey({ targetType: "job", targetId: row.id })),
    ...applicationRows.map((row) => targetKey({ targetType: "application", targetId: row.id })),
    ...offerRows.map((row) => targetKey({ targetType: "offer", targetId: row.id })),
  ]);
}

/** Whether one association is inside the actor's scope, given the visible set. */
export function isAssociationVisible(
  target: DocumentAssociationTarget,
  visibleTargets: ReadonlySet<string>,
): boolean {
  if (target.targetType === "workspace") return true;
  return visibleTargets.has(targetKey(target));
}

/**
 * A document with at least one association is hidden from a viewer whose
 * access is only the workspace-wide default when every one of its associations
 * is out of scope. Explicit access (ownership, an admin role, or an ACL rule
 * that names the viewer) stays authoritative, and a document with no
 * associations is never hidden by this rule.
 */
export function documentHiddenByAssociationScope(input: {
  associations: DocumentAssociationTarget[];
  visibleTargets: ReadonlySet<string>;
  aclGranted: boolean;
}): boolean {
  if (input.aclGranted || input.associations.length === 0) return false;
  return input.associations.every(
    (target) => !isAssociationVisible(target, input.visibleTargets),
  );
}
