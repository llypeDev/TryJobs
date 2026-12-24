import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";

import { generateApiKey, type ApiKeyType } from "@tryjobs/api";
import { apiKeys, db, member, user } from "@tryjobs/db";

import { authenticateApiKey } from "@/server/api/auth";
import {
  createPipelineFixture,
  runPipelineIntegration,
  type PipelineFixture,
} from "@/test-support/pipeline-fixture";

// Only the session guard of the mutating functions needs it.
vi.mock("@/features/workspaces/permissions-server", () => ({ requirePermission: vi.fn() }));

import { listApiKeysWithStatus } from "./data";

const HOUR_MS = 60 * 60_000;

describe.skipIf(!runPipelineIntegration)("API key status on the settings screen", () => {
  let fx: PipelineFixture;
  const people = { active: randomUUID(), suspended: randomUUID(), removed: randomUUID() };
  const raw = new Map<string, string>();

  async function addKey(
    name: string,
    values: { createdById?: string | null; expiresAt?: Date; revokedAt?: Date } = {},
    type: ApiKeyType = "publishable",
  ) {
    const generated = generateApiKey({ type });
    raw.set(name, generated.raw);
    await db.insert(apiKeys).values({
      workspaceId: fx.workspaceId,
      name,
      type: generated.type,
      prefix: generated.prefix,
      last4: generated.last4,
      hashedKey: generated.hashedKey,
      scopes: ["jobs:read"],
      createdById: people.active,
      ...values,
    });
  }

  /** What the API answers to a request signed with the key. */
  async function apiAnswer(name: string): Promise<string> {
    const request = new Request("https://ats.example.test/api/v1/jobs", {
      headers: { "X-API-Key": raw.get(name)! },
    });
    return authenticateApiKey(request, "jobs:read").then(
      () => "accepted",
      (error: Error) => error.message,
    );
  }

  beforeAll(async () => {
    fx = await createPipelineFixture();
    await db.insert(user).values(
      Object.entries(people).map(([name, id]) => ({
        id,
        name: `Fixture ${name}`,
        email: `${id}@example.test`,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    );
    await db.insert(member).values(
      (["active", "suspended"] as const).map((status) => ({
        id: randomUUID(),
        organizationId: fx.workspaceId,
        userId: people[status],
        role: "admin",
        status,
        createdAt: new Date(),
      })),
    );

    await addKey("working");
    await addKey("expires later", { expiresAt: new Date(Date.now() + HOUR_MS) });
    await addKey("expired", { expiresAt: new Date(Date.now() - HOUR_MS) });
    await addKey("revoked", { revokedAt: new Date() });
    await addKey("creator suspended", { createdById: people.suspended });
    await addKey("creator removed", { createdById: people.removed });
    await addKey("creator account deleted", { createdById: null });
    await addKey("secret", {}, "secret");
    await addKey("secret, creator suspended", { createdById: people.suspended }, "secret");
    await addKey("secret, creator removed", { createdById: people.removed }, "secret");
    await addKey("secret, creator account deleted", { createdById: null }, "secret");
  });

  afterAll(async () => {
    await db.delete(apiKeys).where(eq(apiKeys.workspaceId, fx.workspaceId));
    await fx.cleanup();
    await db.delete(user).where(inArray(user.id, Object.values(people)));
  });

  it("agrees with what the API accepts", async () => {
    const listed = await listApiKeysWithStatus(fx.workspaceId);
    const shown = Object.fromEntries(listed.map((key) => [key.name, key.status]));
    const creatorLeft = "This API key's creator is no longer an active member of the workspace.";

    expect(shown).toEqual({
      working: "active",
      "expires later": "active",
      expired: "expired",
      revoked: "revoked",
      "creator suspended": "active",
      "creator removed": "active",
      "creator account deleted": "active",
      secret: "active",
      "secret, creator suspended": "creator_left",
      "secret, creator removed": "creator_left",
      "secret, creator account deleted": "creator_left",
    });
    expect(
      Object.fromEntries(
        await Promise.all(listed.map(async (key) => [key.name, await apiAnswer(key.name)] as const)),
      ),
    ).toEqual({
      working: "accepted",
      "expires later": "accepted",
      expired: "This API key has expired.",
      revoked: "This API key has been revoked.",
      "creator suspended": "accepted",
      "creator removed": "accepted",
      "creator account deleted": "accepted",
      secret: "accepted",
      "secret, creator suspended": creatorLeft,
      "secret, creator removed": creatorLeft,
      "secret, creator account deleted": creatorLeft,
    });
  });
});
