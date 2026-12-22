import "server-only";

import { sql } from "drizzle-orm";

import { applications } from "@tryjobs/db";

/**
 * The part of `applications.snapshot` that `readApplicationOrigin` reads. The
 * rest is the candidate's whole profile, too much to load for a list.
 */
export const applicationOriginSql = sql<unknown>`jsonb_build_object('channel', ${applications.snapshot}->'channel', 'attribution', ${applications.snapshot}->'attribution')`;
