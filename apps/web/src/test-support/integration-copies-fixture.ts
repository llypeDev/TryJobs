import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

import {
  apiIdempotencyKeys,
  apiKeys,
  candidateNotes,
  db,
  domainEventOutbox,
  slackDeliveries,
  webhookDeliveries,
  webhookEndpoints,
} from "@tryjobs/db";

/** The candidate and applications a stored copy is about. */
export type CopySubject = { candidateId: string; applicationId: string; email: string };

/**
 * Writes the copies of candidate data integrations keep outside the candidate
 * record (sent and queued webhooks, Slack messages, the domain event log and
 * stored API responses), and reads back what is left of them.
 */
export async function createIntegrationCopies(input: { workspaceId: string; userId: string }) {
  const { workspaceId, userId } = input;
  const [endpoint] = await db
    .insert(webhookEndpoints)
    .values({
      workspaceId,
      url: "https://hooks.example.test/tryjobs",
      secretCiphertext: "x",
      secretIv: "x",
      secretTag: "x",
      events: ["candidate.updated", "application.created"],
    })
    .returning({ id: webhookEndpoints.id });
  const [key] = await db
    .insert(apiKeys)
    .values({
      workspaceId,
      name: "Integration copies",
      type: "secret",
      environment: "test",
      prefix: "tryjobs_sk_test_",
      last4: "copy",
      hashedKey: randomUUID(),
      scopes: ["candidates:write"],
      createdById: userId,
    })
    .returning({ id: apiKeys.id });

  return {
    endpointId: endpoint!.id,
    apiKeyId: key!.id,
    async add({ candidateId, applicationId, email }: CopySubject) {
      const candidate = { id: candidateId, email, name: "Synthetic Person" };
      const application = { id: applicationId, email };
      await db.insert(webhookDeliveries).values([
        // Sent long ago and waiting to be retried: both hold the same data.
        { status: "success", event: "candidate.updated", payload: { data: { candidate } } },
        { status: "failed", event: "application.created", payload: { data: { application } } },
      ].map((row) => ({ ...row, workspaceId, endpointId: endpoint!.id })));
      await db.insert(slackDeliveries).values({
        workspaceId,
        event: "application.created",
        channelId: "C123",
        payload: { text: email, _tryjobs: { applicationIds: [applicationId] } },
        status: "success",
      });
      await db.insert(domainEventOutbox).values({
        workspaceId,
        eventName: "candidate.updated",
        eventVersion: 1,
        schemaVersion: 1,
        aggregateType: "candidate",
        aggregateId: candidateId,
        payload: { candidate },
      });
      const [note] = await db
        .insert(candidateNotes)
        .values({ workspaceId, candidateId, authorId: userId, body: email })
        .returning({ id: candidateNotes.id });
      const stored = { workspaceId, apiKeyId: key!.id, method: "POST", requestHash: "x", status: "completed" };
      await db.insert(apiIdempotencyKeys).values([
        // As the routes store them: the path without the id, and a note that
        // does not say whose it is.
        {
          ...stored,
          path: "/api/v1/candidates",
          idempotencyKey: randomUUID(),
          responseStatus: 201,
          responseBody: { data: candidate },
          expiresAt: new Date(Date.now() + 60 * 60_000),
        },
        {
          ...stored,
          path: "/api/v1/candidates/{id}/notes",
          idempotencyKey: randomUUID(),
          responseStatus: 201,
          responseBody: { id: note!.id, body: email },
          expiresAt: new Date(Date.now() + 60 * 60_000),
        },
      ]);
    },
    /** How many stored copies still mention this text, by table. */
    async mentions(text: string) {
      const [webhooks, slack, events, responses] = await Promise.all([
        db.select().from(webhookDeliveries).where(eq(webhookDeliveries.workspaceId, workspaceId)),
        db.select().from(slackDeliveries).where(eq(slackDeliveries.workspaceId, workspaceId)),
        db.select().from(domainEventOutbox).where(eq(domainEventOutbox.workspaceId, workspaceId)),
        db.select().from(apiIdempotencyKeys).where(eq(apiIdempotencyKeys.workspaceId, workspaceId)),
      ]);
      const count = (rows: unknown[]) => rows.filter((row) => JSON.stringify(row).includes(text)).length;
      return {
        webhooks: count(webhooks),
        slack: count(slack),
        events: count(events),
        responses: count(responses),
      };
    },
  };
}

/** What `add` writes for one candidate. */
export const ALL_COPIES = { webhooks: 2, slack: 1, events: 1, responses: 2 };
export const NO_COPIES = { webhooks: 0, slack: 0, events: 0, responses: 0 };
