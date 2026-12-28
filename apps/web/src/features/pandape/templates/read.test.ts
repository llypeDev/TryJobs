import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { readPandapeRoles } from "./read";

const role = (key: string, ids: number[], source: "model" | "process" = "model") => ({
  key,
  source,
  label: key,
  code: null,
  ids,
});

describe("readPandapeRoles", () => {
  it("tries the next entries of a role and reports what the key cannot read", async () => {
    const readModel = vi.fn(async (id: number) => (id === 3 ? { job: "Caixa" } : null));
    const client = {
      readModel,
      readProcess: vi.fn(async (id: number) => ({ idVacancy: id, job: "Analista" })),
      listFolders: vi.fn(async (id: number) => [{ idVacancyFolder: 1, name: `Pasta ${id}`, sort: 1 }]),
      listQuestions: vi.fn(async () => []),
    };
    const readings = await readPandapeRoles(client, [
      role("cashier", [1, 2, 3]),
      role("other company", [4, 5, 6, 3]),
      role("analyst", [9, 8], "process"),
    ]);
    expect(readings.map((reading) => [reading.key, reading.draft?.title ?? null])).toEqual([
      ["cashier", "Caixa"],
      ["other company", null],
      ["analyst", "Analista"],
    ]);
    // The folders come from the entry that was read, and three tries are enough.
    expect(readings[0]!.draft?.folders).toEqual([{ name: "Pasta 3", sort: 1 }]);
    expect(readModel.mock.calls.map(([id]) => id).sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(client.readProcess).toHaveBeenCalledTimes(1);
  });

  it("reads at most four roles at a time and passes failures on", async () => {
    let running = 0;
    let most = 0;
    const client = {
      readModel: async () => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running -= 1;
        return { job: "Caixa" };
      },
      readProcess: async () => null,
      listFolders: async () => [],
      listQuestions: async () => [],
    };
    const roles = Array.from({ length: 12 }, (_, index) => role(`r${index}`, [index + 1]));
    expect((await readPandapeRoles(client, roles)).map((reading) => reading.key)).toEqual(roles.map((r) => r.key));
    expect(most).toBe(4);
    await expect(
      readPandapeRoles({ ...client, listQuestions: () => Promise.reject(new Error("rateLimited")) }, roles),
    ).rejects.toThrow("rateLimited");
  });
});
