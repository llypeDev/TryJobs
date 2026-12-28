import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db, orgUnits } from "@tryjobs/db";

import { shortBranchName } from "./branch-name";
import type { OrgUnitKind } from "./snapshot";

const idsOf = (path: string) => path.split("/").filter(Boolean);

/** The branch each unit path runs through, by path: the nearest one, named short. */
export async function branchesByPath(
  workspaceId: string,
  paths: readonly (string | null)[],
): Promise<Map<string, { id: string; name: string }>> {
  const unique = [...new Set(paths.filter((path): path is string => path !== null))];
  if (unique.length === 0) return new Map();
  const rows = await db
    .select({ id: orgUnits.id, name: orgUnits.name, kind: orgUnits.kind })
    .from(orgUnits)
    .where(
      and(
        eq(orgUnits.workspaceId, workspaceId),
        inArray(orgUnits.id, [...new Set(unique.flatMap(idsOf))]),
        inArray(orgUnits.kind, ["company", "branch"] satisfies OrgUnitKind[]),
      ),
    );
  const byId = new Map(rows.map((row) => [row.id, row]));
  const branches = new Map<string, { id: string; name: string }>();
  for (const path of unique) {
    const above = idsOf(path).flatMap((id) => byId.get(id) ?? []);
    const branch = above.findLast((unit) => unit.kind === "branch");
    if (!branch) continue;
    const company = above.findLast((unit) => unit.kind === "company");
    branches.set(path, {
      id: branch.id,
      name: shortBranchName(branch.name, company?.name ?? null),
    });
  }
  return branches;
}

/**
 * The name to show for each unit where there is room for only one: its branch,
 * which is what people call the place, or its own when no branch is above it.
 */
export async function unitPlaces(
  workspaceId: string,
  unitIds: readonly (string | null)[],
): Promise<Map<string, string>> {
  const ids = [...new Set(unitIds.filter((id): id is string => id !== null))];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: orgUnits.id, name: orgUnits.name, path: orgUnits.path })
    .from(orgUnits)
    .where(and(eq(orgUnits.workspaceId, workspaceId), inArray(orgUnits.id, ids)));
  const branches = await branchesByPath(
    workspaceId,
    rows.map((row) => row.path),
  );
  return new Map(rows.map((row) => [row.id, branches.get(row.path)?.name ?? row.name]));
}
