import "server-only";

import { and, eq, inArray, or, sql, type AnyColumn } from "drizzle-orm";

import {
  apiIdempotencyKeys,
  candidateNotes,
  type db,
  domainEventOutbox,
  slackDeliveries,
  webhookDeliveries,
} from "@tryjobs/db";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Integrations keep their own copy of candidate data: sent and queued webhook
 * and Slack deliveries, the domain event log the webhook recovery rebuilds
 * deliveries from, and the API responses stored to answer a repeated
 * `Idempotency-Key`. None of them has a foreign key to the candidate, so they
 * survive unless they are removed by hand. Permanent deletion and retention
 * anonymization both go through here, so neither can miss one. Call it while the
 * candidate's notes still exist.
 */
export async function deleteIntegrationCopies(
  tx: Transaction,
  input: { workspaceId: string; candidateId: string; applicationIds: string[] },
): Promise<void> {
  const { workspaceId } = input;
  const relatedIds = [input.candidateId, ...input.applicationIds];
  // Reads the payload as text once, however many ids there are.
  const mentions = (column: AnyColumn, ids: string[]) =>
    sql`${column}::text like any (array[${sql.join(
      ids.map((id) => sql`${`%${id}%`}`),
      sql`, `,
    )}])`;

  await tx
    .delete(webhookDeliveries)
    .where(
      and(
        eq(webhookDeliveries.workspaceId, workspaceId),
        mentions(webhookDeliveries.payload, relatedIds),
      ),
    );
  await tx
    .delete(slackDeliveries)
    .where(
      and(
        eq(slackDeliveries.workspaceId, workspaceId),
        mentions(slackDeliveries.payload, relatedIds),
      ),
    );
  await tx
    .delete(domainEventOutbox)
    .where(
      and(
        eq(domainEventOutbox.workspaceId, workspaceId),
        or(
          inArray(domainEventOutbox.aggregateId, relatedIds),
          mentions(domainEventOutbox.payload, relatedIds),
        ),
      ),
    );
  // The one response with personal data that does not say whose it is: a note.
  const notes = await tx
    .select({ id: candidateNotes.id })
    .from(candidateNotes)
    .where(
      and(
        eq(candidateNotes.workspaceId, workspaceId),
        eq(candidateNotes.candidateId, input.candidateId),
      ),
    );
  await tx
    .delete(apiIdempotencyKeys)
    .where(
      and(
        eq(apiIdempotencyKeys.workspaceId, workspaceId),
        mentions(apiIdempotencyKeys.responseBody, [
          ...relatedIds,
          ...notes.map((note) => note.id),
        ]),
      ),
    );
}
