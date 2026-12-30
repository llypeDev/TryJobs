import "server-only";

import { and, eq } from "drizzle-orm";

import { customRoles, db } from "@tryjobs/db";

import { isBuiltinRole } from "./permissions";

/** What a workspace calls one of its own roles. Null for a built-in: those are named in the reader's language. */
export async function customRoleName(organizationId: string, key: string): Promise<string | null> {
  if (isBuiltinRole(key)) return null;
  const [role] = await db
    .select({ name: customRoles.name })
    .from(customRoles)
    .where(and(eq(customRoles.workspaceId, organizationId), eq(customRoles.key, key)))
    .limit(1);
  return role?.name ?? null;
}
