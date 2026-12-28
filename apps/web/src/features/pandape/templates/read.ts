import "server-only";

import type { PandapeClient } from "../client";
import { pandapeTemplateDraft, type PandapeRoleDetail, type PandapeTemplateDraft } from "./draft";
import type { PandapeRole } from "./groups";

/** Roles read at the same time; each needs up to five requests, one after the other. */
const PARALLEL_ROLES = 4;
/** Entries tried before a role counts as unreadable: other companies' models come back empty. */
const MAX_TRIES = 3;

export type PandapeRoleReading =
  | { key: string; draft: PandapeTemplateDraft }
  /** The key does not cover the company that owns the role. */
  | { key: string; draft: null };

type Reader = Pick<PandapeClient, "readModel" | "readProcess" | "listFolders" | "listQuestions">;

export type PandapeRoleRequest = Pick<PandapeRole, "key" | "source" | "label" | "code" | "ids">;

async function readRole(client: Reader, role: PandapeRoleRequest): Promise<PandapeRoleReading> {
  for (const id of role.ids.slice(0, MAX_TRIES)) {
    const detail: PandapeRoleDetail | null =
      role.source === "model" ? await client.readModel(id) : await client.readProcess(id);
    if (!detail) continue;
    const folders = await client.listFolders(id);
    const questions = await client.listQuestions(id);
    return { key: role.key, draft: pandapeTemplateDraft(role, detail, questions, folders) };
  }
  return { key: role.key, draft: null };
}

/** What each role says in Pandapé, in the order asked. */
export async function readPandapeRoles(
  client: Reader,
  roles: readonly PandapeRoleRequest[],
): Promise<PandapeRoleReading[]> {
  const readings = new Array<PandapeRoleReading>(roles.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(PARALLEL_ROLES, roles.length) }, async () => {
      while (next < roles.length) {
        const index = next;
        next += 1;
        readings[index] = await readRole(client, roles[index]!);
      }
    }),
  );
  return readings;
}
