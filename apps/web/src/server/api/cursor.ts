import { sql, type Column } from "drizzle-orm";
import { ApiError, type Cursor } from "@tryjobs/api";

// A JS Date would truncate the ordering key to milliseconds. Keep the
// PostgreSQL value as UTC text for both the cursor and the next comparison.
export function cursorTimestamp(column: Column) {
  return sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}

export function beforeCursor(table: { createdAt: Column; id: Column }, cursor: Cursor | null) {
  if (!cursor) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3,6}Z$/.test(cursor.createdAt) ||
      Number.isNaN(Date.parse(cursor.createdAt))) {
    throw ApiError.badRequest("Invalid `cursor`.");
  }
  return sql`(${table.createdAt}, ${table.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id})`;
}
