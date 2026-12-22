import "server-only";

import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";

import { applications, db, interviews, jobs, offers } from "@tryjobs/db";

/**
 * Confidential jobs, outside the dashboard.
 *
 * Inside the dashboard a confidential job is a matter of role scope (see
 * `features/search/scope.ts`). This module answers the other question: does an
 * event about to leave the workspace, or about to be announced to people who
 * were not asked, belong to a confidential job? Such an event is not delivered
 * to webhooks or chat channels and starts no automation, and its in-app
 * notification goes only to members who can open the job.
 */

type Payload = Record<string, unknown>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const record = (value: unknown): Payload | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Payload) : undefined;

const id = (value: unknown): string | undefined =>
  typeof value === "string" && UUID.test(value) ? value : undefined;

export type EventJobReference = {
  jobIds: string[];
  applicationIds: string[];
  interviewIds: string[];
  offerIds: string[];
};

/**
 * Every way an event payload names a job: the job itself, or an application,
 * interview or offer that belongs to one. Entities are read one level deep,
 * which is how every emitter shapes its payload (`{ application: { jobId } }`).
 */
export function eventJobReference(data: Payload): EventJobReference {
  const jobIds = new Set<string>();
  const applicationIds = new Set<string>();
  const interviewIds = new Set<string>();
  const offerIds = new Set<string>();
  const add = (set: Set<string>, value: unknown) => {
    const found = id(value);
    if (found) set.add(found);
  };

  add(jobIds, data.jobId);
  add(applicationIds, data.applicationId);
  add(interviewIds, data.interviewId);
  add(offerIds, data.offerId);
  add(jobIds, record(data.job)?.id);
  add(applicationIds, record(data.application)?.id);
  add(interviewIds, record(data.interview)?.id);
  add(offerIds, record(data.offer)?.id);
  for (const value of Object.values(data)) {
    const entity = record(value);
    if (!entity) continue;
    add(jobIds, entity.jobId);
    add(applicationIds, entity.applicationId);
    add(interviewIds, entity.interviewId);
    add(offerIds, entity.offerId);
  }
  return {
    jobIds: [...jobIds],
    applicationIds: [...applicationIds],
    interviewIds: [...interviewIds],
    offerIds: [...offerIds],
  };
}

/**
 * The confidential job an event belongs to, with the fields the access rule
 * reads, or null when the event names no confidential job.
 */
export async function confidentialJobOfEvent(
  workspaceId: string,
  data: Payload,
  database: Pick<typeof db, "select"> = db,
): Promise<{
  id: string;
  department: string | null;
  region: string | null;
  confidential: true;
} | null> {
  const reference = eventJobReference(data);
  const routes: SQL[] = [];
  if (reference.jobIds.length > 0) routes.push(inArray(jobs.id, reference.jobIds));
  if (reference.applicationIds.length > 0) {
    routes.push(
      sql`${jobs.id} in (select ${applications.jobId} from ${applications} where ${applications.workspaceId} = ${workspaceId} and ${inArray(applications.id, reference.applicationIds)})`,
    );
  }
  if (reference.interviewIds.length > 0) {
    routes.push(
      sql`${jobs.id} in (select ${interviews.jobId} from ${interviews} where ${interviews.workspaceId} = ${workspaceId} and ${inArray(interviews.id, reference.interviewIds)})`,
    );
  }
  if (reference.offerIds.length > 0) {
    routes.push(
      sql`${jobs.id} in (select ${offers.jobId} from ${offers} where ${offers.workspaceId} = ${workspaceId} and ${inArray(offers.id, reference.offerIds)})`,
    );
  }
  if (routes.length === 0) return null;
  const [job] = await database
    .select({
      id: jobs.id,
      department: jobs.department,
      region: jobs.jobLocationRegion,
    })
    .from(jobs)
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.confidential, true), or(...routes)))
    .limit(1);
  return job ? { ...job, confidential: true } : null;
}
