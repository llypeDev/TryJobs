import "server-only";

import { and, eq, exists, sql, type Column, type SQL } from "drizzle-orm";

import { db, member, user } from "@tryjobs/db";

/**
 * The address of the `user` being read, or null once they cannot sign in to the
 * workspace. For what goes out by itself about candidates, such as reminders and
 * signed documents: suspending an account does not reach a mailbox, and whoever
 * left the company still reads theirs.
 */
export function activeMemberEmail(workspaceId: string | Column): SQL<string | null> {
  const active = exists(
    db
      .select({ id: member.id })
      .from(member)
      .where(
        and(
          eq(member.organizationId, workspaceId),
          eq(member.userId, user.id),
          eq(member.status, "active"),
        ),
      ),
  );
  return sql<string | null>`case when ${active} then ${user.email} end`;
}
