import "server-only";

import { asc, sql, type SQL } from "drizzle-orm";

import { orgUnits } from "@tryjobs/db";

/** `%`, `_` and `\` typed by a person are plain characters, not wildcards. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/**
 * How units are matched and ranked by a typed name or code, for every unit
 * search (the org chart and the job's unit picker), so both give the same
 * answer. The best match comes first: an exact code or name, then one that
 * starts with the term, then one that only contains it. Ties go to the unit
 * higher up the chart, so typing a branch's code lists the branch before the
 * departments below it, whose codes start the same way.
 */
export function unitSearchSql(term: string): { where: SQL; orderBy: SQL[] } {
  const lowered = term.toLowerCase();
  const escaped = escapeLike(lowered);
  const contains = `%${escaped}%`;
  const prefix = `${escaped}%`;
  const code = sql`lower(${orgUnits.externalId})`;
  const name = sql`lower(${orgUnits.name})`;
  return {
    where: sql`(${name} like ${contains} or ${code} like ${contains})`,
    orderBy: [
      sql`case when ${code} = ${lowered} or ${name} = ${lowered} then 0 when ${code} like ${prefix} or ${name} like ${prefix} then 1 else 2 end`,
      sql`length(${orgUnits.path})`,
      asc(orgUnits.name),
      asc(orgUnits.externalId),
    ],
  };
}
