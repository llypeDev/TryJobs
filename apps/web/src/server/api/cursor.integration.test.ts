import { and, desc, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { decodeCursor, paginate, type Cursor } from "@tryjobs/api";
import { db, tasks } from "@tryjobs/db";
import { createPipelineFixture, runPipelineIntegration } from "@/test-support/pipeline-fixture";
import { beforeCursor, cursorTimestamp } from "./cursor";

describe.skipIf(!runPipelineIntegration)("API cursor precision", () => {
  it("paginates sub-millisecond rows and breaks timestamp ties by id", async () => {
    const fx = await createPipelineFixture();
    try {
      const times = ["123900", "123400", "123400"];
      for (const part of times) {
        await db.insert(tasks).values({
          workspaceId: fx.workspaceId,
          ownerId: fx.userId,
          createdById: fx.userId,
          title: "Synthetic task",
          createdAt: sql`${"2026-01-01T12:00:00." + part + "Z"}::timestamptz`,
        });
      }
      let cursor: Cursor | null = null;
      const seen = new Set<string>();
      for (const part of times) {
        const rows = await db
          .select({ id: tasks.id, createdAt: cursorTimestamp(tasks.createdAt) })
          .from(tasks)
          .where(and(eq(tasks.workspaceId, fx.workspaceId), beforeCursor(tasks, cursor)))
          .orderBy(desc(tasks.createdAt), desc(tasks.id))
          .limit(2);
        const page = paginate(rows, 1, (row) => row);
        expect(page.items[0]?.createdAt).toBe(`2026-01-01T12:00:00.${part}Z`);
        seen.add(page.items[0]!.id);
        cursor = decodeCursor(page.meta.nextCursor);
      }
      expect(cursor).toBeNull();
      expect(seen.size).toBe(3);
    } finally {
      await fx.cleanup();
    }
  });
});
