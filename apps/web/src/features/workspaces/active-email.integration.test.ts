import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

import { db, member, signatureEnvelopes, user, type Member } from "@tryjobs/db";

import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

vi.mock("server-only", () => ({}));

import { loadEnvelopeSender } from "@/lib/esign/native/notices";

import { activeMemberEmail } from "./active-email";

describe.skipIf(!runPipelineIntegration)("emails that go out by themselves (database)", () => {
  let fx: PipelineFixture;
  let elsewhere: PipelineFixture;
  let address: string;
  const memberId = randomUUID();

  const emailIn = async (workspaceId: string) => {
    const [row] = await db
      .select({ email: activeMemberEmail(workspaceId) })
      .from(user)
      .where(eq(user.id, fx.userId));
    return row!.email;
  };
  const setStatus = (status: Member["status"]) =>
    db.update(member).set({ status }).where(eq(member.id, memberId));

  beforeAll(async () => {
    [fx, elsewhere] = [await createPipelineFixture(), await createPipelineFixture()];
    const [row] = await db.select().from(user).where(eq(user.id, fx.userId));
    address = row!.email;
  });
  afterAll(async () => {
    await fx?.cleanup();
    await elsewhere?.cleanup();
  });

  it("reach a teammate only while they can sign in to that workspace", async () => {
    expect(await emailIn(fx.workspaceId)).toBeNull();
    await db.insert(member).values({
      id: memberId,
      organizationId: fx.workspaceId,
      userId: fx.userId,
      role: "recruiter",
      createdAt: new Date(),
    });
    expect(await emailIn(fx.workspaceId)).toBe(address);
    expect(await emailIn(elsewhere.workspaceId)).toBeNull();
    for (const status of ["suspended", "inactive"] as const) {
      await setStatus(status);
      expect(await emailIn(fx.workspaceId)).toBeNull();
    }
  });

  it("do not send a signed document to whoever lost access after asking for it", async () => {
    const [envelope] = await db
      .insert(signatureEnvelopes)
      .values({
        workspaceId: fx.workspaceId,
        provider: "native",
        providerEnvelopeId: `native:${randomUUID()}`,
        createdById: fx.userId,
      })
      .returning({ id: signatureEnvelopes.id });
    const sender = () => loadEnvelopeSender(db, fx.workspaceId, envelope!.id);
    await setStatus("active");
    expect(await sender()).toMatchObject({ id: fx.userId, email: address });
    await setStatus("suspended");
    expect(await sender()).toMatchObject({ id: fx.userId, email: null });
  });
});
