import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { db, notifications } from "@tryjobs/db";

import { addMember, removeUsers } from "@/test-support/member-fixture";
import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

vi.mock("server-only", () => ({}));

import { notifyInboxEvent } from "./inbox";

// Erasing a candidate finds these notices by the ids they carry, because the
// text can say who the notice was about.
describe.skipIf(!runPipelineIntegration)("records named by a team notice (database)", () => {
  let fx: PipelineFixture;
  let ownerId: string;

  beforeAll(async () => {
    fx = await createPipelineFixture();
    ownerId = await addMember(fx.workspaceId, "owner");
  });

  afterAll(async () => {
    await fx?.cleanup();
    if (ownerId) await removeUsers([ownerId]);
  });

  async function metadataOf(event: Parameters<typeof notifyInboxEvent>[1], data: Record<string, unknown>) {
    const eventId = randomUUID();
    await notifyInboxEvent(fx.workspaceId, event, data, undefined, eventId);
    const [notice] = await db
      .select({ metadata: notifications.metadata })
      .from(notifications)
      .where(and(eq(notifications.userId, ownerId), eq(notifications.dedupeKey, `event:${eventId}`)));
    return notice?.metadata;
  }

  it("carries the candidate and the application of a move", async () => {
    const candidateId = randomUUID();
    const applicationId = randomUUID();

    expect(
      await metadataOf("application.stage_changed", {
        candidate: { id: candidateId, name: "Sample Person" },
        application: { id: applicationId, candidateId, jobId: fx.jobId },
        job: { id: fx.jobId, title: "Sample job" },
      }),
    ).toMatchObject({ event: "application.stage_changed", candidateId, applicationId });
  });

  it("carries the offer and the document, whichever shape the event has", async () => {
    const offerId = randomUUID();
    const documentId = randomUUID();
    const candidateId = randomUUID();

    expect(await metadataOf("offer.created", { offer: { id: offerId }, candidateId })).toMatchObject({
      offerId,
      candidateId,
    });
    expect(await metadataOf("document.signature_sent", { documentId, candidateId })).toMatchObject({
      documentId,
      candidateId,
    });
  });

  it("adds nothing to a notice that is not about a person", async () => {
    const metadata = await metadataOf("job.published", { job: { id: fx.jobId, title: "Sample job" } });

    expect(metadata).toMatchObject({ event: "job.published" });
    expect(Object.keys(metadata as object).filter((key) => key.endsWith("Id"))).toEqual([]);
  });
});
