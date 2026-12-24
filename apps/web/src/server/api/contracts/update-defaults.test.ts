import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/server/api/auth", () => ({
  requireOperation: vi.fn(),
  authenticateApiKey: vi.fn(),
  hasApiScope: () => true,
}));
vi.mock("@/server/api/idempotency", () => ({
  reserveIdempotencyKey: vi.fn(),
  releaseIdempotencyReservation: vi.fn(),
}));

import { apiContracts } from "./registry";

/** Fields the schema fills in by itself when the request leaves them out. */
function injectedFields(schema: z.ZodObject): string[] {
  return Object.entries(schema.shape)
    .filter(([, field]) => {
      const parsed = z.safeParse(field, undefined);
      return parsed.success && parsed.data !== undefined;
    })
    .map(([name]) => name);
}

const updates = apiContracts.filter((contract) => contract.method === "PATCH");

// A field left out of an update means "keep what is stored". A default on it
// overwrites the stored value instead: renaming a finished task through the API
// once reopened it and lowered its priority.
describe("update endpoints", () => {
  it("covers every PATCH endpoint", () => {
    expect(updates.map((contract) => contract.operationId)).toContain("updateTask");
    for (const contract of updates) {
      expect(contract.requestBody, contract.operationId).toBeInstanceOf(z.ZodObject);
    }
  });

  it.each(updates.map((contract) => [contract.operationId, contract.requestBody] as const))(
    "%s changes only the fields it receives",
    (_operationId, schema) => {
      expect(injectedFields(schema as z.ZodObject)).toEqual([]);
    },
  );
});
