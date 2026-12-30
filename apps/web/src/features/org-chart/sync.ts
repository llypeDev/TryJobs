import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";

import {
  db,
  member,
  orgImports,
  orgPeople,
  orgUnits,
  user,
  type OrgImportCounts,
  type OrgImportSummary,
} from "@tryjobs/db";

import type { loadAccessChange } from "./access";
import type { OrgSnapshotPlan } from "./snapshot";

const BATCH = 500;

function chunks<T>(rows: readonly T[], size = BATCH): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < rows.length; index += size) {
    out.push(rows.slice(index, index + size));
  }
  return out;
}

const emptyCounts = (total: number): OrgImportCounts => ({
  total,
  created: 0,
  updated: 0,
  deactivated: 0,
});

/**
 * Replace the workspace's org chart with a validated load. Rows are matched by
 * external id: known ones are updated in place (keeping their ids, so links to
 * them survive), new ones are created, and those the load no longer has are
 * marked inactive. An existing link between a person and a workspace member is
 * never touched; a person with no link gets one when their email in the load is
 * the email of exactly one member and of no other person.
 *
 * One transaction, serialized per workspace, so a failed load changes nothing
 * and two loads cannot interleave. `access` runs in it, for the accounts that
 * follow the chart.
 */
export async function importOrgSnapshot(input: {
  workspaceId: string;
  actorId: string | null;
  plan: OrgSnapshotPlan;
  access?: ReturnType<typeof loadAccessChange>["apply"];
}): Promise<OrgImportSummary> {
  const { workspaceId, actorId, plan, access } = input;

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`org-import:${workspaceId}`}))`,
    );

    // Units
    const existingUnits = await tx
      .select({
        id: orgUnits.id,
        externalId: orgUnits.externalId,
        parentId: orgUnits.parentId,
        name: orgUnits.name,
        kind: orgUnits.kind,
        path: orgUnits.path,
        active: orgUnits.active,
      })
      .from(orgUnits)
      .where(eq(orgUnits.workspaceId, workspaceId));
    const unitByExternalId = new Map(existingUnits.map((unit) => [unit.externalId, unit]));

    const unitCounts = emptyCounts(plan.units.length);
    const unitIdByExternalId = new Map<string, string>();
    const unitPathByExternalId = new Map<string, string>();
    const unitWrites: (typeof orgUnits.$inferInsert)[] = [];

    // `plan.units` lists parents first, so a parent's id and path are known
    // by the time its children are read.
    for (const unit of plan.units) {
      const existing = unitByExternalId.get(unit.externalId);
      const id = existing?.id ?? randomUUID();
      const parentId = unit.parentExternalId
        ? (unitIdByExternalId.get(unit.parentExternalId) ?? null)
        : null;
      const parentPath = unit.parentExternalId
        ? (unitPathByExternalId.get(unit.parentExternalId) ?? "/")
        : "/";
      const path = `${parentPath}${id}/`;
      unitIdByExternalId.set(unit.externalId, id);
      unitPathByExternalId.set(unit.externalId, path);

      if (!existing) {
        unitCounts.created += 1;
      } else if (
        existing.parentId === parentId &&
        existing.name === unit.name &&
        existing.kind === unit.kind &&
        existing.path === path &&
        existing.active
      ) {
        continue;
      } else {
        unitCounts.updated += 1;
      }
      unitWrites.push({
        id,
        workspaceId,
        externalId: unit.externalId,
        parentId,
        name: unit.name,
        kind: unit.kind,
        path,
        active: true,
      });
    }

    for (const batch of chunks(unitWrites)) {
      await tx
        .insert(orgUnits)
        .values(batch)
        .onConflictDoUpdate({
          target: orgUnits.id,
          set: {
            parentId: sql`excluded.parent_id`,
            name: sql`excluded.name`,
            kind: sql`excluded.kind`,
            path: sql`excluded.path`,
            active: sql`true`,
            updatedAt: sql`now()`,
          },
        });
    }

    const goneUnitIds = existingUnits
      .filter((unit) => unit.active && !unitIdByExternalId.has(unit.externalId))
      .map((unit) => unit.id);
    unitCounts.deactivated = goneUnitIds.length;
    for (const batch of chunks(goneUnitIds)) {
      await tx
        .update(orgUnits)
        .set({ active: false })
        .where(and(eq(orgUnits.workspaceId, workspaceId), inArray(orgUnits.id, batch)));
    }

    // People. Managers point at other people, who may sit in a later batch, so
    // rows are written first and reporting lines second.
    const existingPeople = await tx
      .select({
        id: orgPeople.id,
        externalId: orgPeople.externalId,
        name: orgPeople.name,
        jobTitle: orgPeople.jobTitle,
        email: orgPeople.email,
        unitId: orgPeople.unitId,
        managerId: orgPeople.managerId,
        active: orgPeople.active,
      })
      .from(orgPeople)
      .where(eq(orgPeople.workspaceId, workspaceId));
    const personByExternalId = new Map(
      existingPeople.map((person) => [person.externalId, person]),
    );

    const peopleCounts = emptyCounts(plan.people.length);
    const personIdByExternalId = new Map<string, string>();
    for (const person of plan.people) {
      personIdByExternalId.set(
        person.externalId,
        personByExternalId.get(person.externalId)?.id ?? randomUUID(),
      );
    }

    const personWrites: (typeof orgPeople.$inferInsert)[] = [];
    const managerWrites: { id: string; managerId: string | null }[] = [];
    for (const person of plan.people) {
      const existing = personByExternalId.get(person.externalId);
      const id = personIdByExternalId.get(person.externalId)!;
      const unitId = person.unitExternalId
        ? (unitIdByExternalId.get(person.unitExternalId) ?? null)
        : null;
      const managerId = person.managerExternalId
        ? (personIdByExternalId.get(person.managerExternalId) ?? null)
        : null;

      const fieldsChanged =
        !existing ||
        existing.name !== person.name ||
        existing.jobTitle !== person.jobTitle ||
        existing.email !== person.email ||
        existing.unitId !== unitId ||
        !existing.active;
      const managerChanged = (existing?.managerId ?? null) !== managerId;

      if (!existing) peopleCounts.created += 1;
      else if (fieldsChanged || managerChanged) peopleCounts.updated += 1;

      if (fieldsChanged) {
        personWrites.push({
          id,
          workspaceId,
          externalId: person.externalId,
          name: person.name,
          jobTitle: person.jobTitle,
          email: person.email,
          unitId,
          active: true,
        });
      }
      if (managerChanged) managerWrites.push({ id, managerId });
    }

    for (const batch of chunks(personWrites)) {
      await tx
        .insert(orgPeople)
        .values(batch)
        .onConflictDoUpdate({
          target: orgPeople.id,
          set: {
            name: sql`excluded.name`,
            jobTitle: sql`excluded.job_title`,
            email: sql`excluded.email`,
            unitId: sql`excluded.unit_id`,
            active: sql`true`,
            updatedAt: sql`now()`,
          },
        });
    }

    for (const batch of chunks(managerWrites)) {
      const values = sql.join(
        batch.map((row) => sql`(${row.id}::uuid, ${row.managerId}::uuid)`),
        sql`, `,
      );
      await tx.execute(sql`
        update ${orgPeople}
        set manager_id = v.manager_id, updated_at = now()
        from (values ${values}) as v(id, manager_id)
        where ${orgPeople.id} = v.id and ${orgPeople.workspaceId} = ${workspaceId}
      `);
    }

    const gonePeopleIds = existingPeople
      .filter((person) => person.active && !personIdByExternalId.has(person.externalId))
      .map((person) => person.id);
    peopleCounts.deactivated = gonePeopleIds.length;
    for (const batch of chunks(gonePeopleIds)) {
      await tx
        .update(orgPeople)
        .set({ active: false })
        .where(
          and(eq(orgPeople.workspaceId, workspaceId), inArray(orgPeople.id, batch)),
        );
    }

    // Link people to members by email. Only where it is unambiguous: one active
    // person with that email, one member, neither linked yet.
    const linked = await tx.execute(sql`
      update ${orgPeople} as person
      set member_id = linked.id, updated_at = now()
      from ${member} as linked
      inner join ${user} as account on account.id = linked.user_id
      where person.workspace_id = ${workspaceId}
        and person.active
        and person.member_id is null
        and person.email is not null
        and linked.organization_id = ${workspaceId}
        and lower(account.email) = person.email
        and not exists (
          select 1 from ${orgPeople} as taken
          where taken.workspace_id = ${workspaceId} and taken.member_id = linked.id
        )
        and not exists (
          select 1 from ${orgPeople} as twin
          where twin.workspace_id = ${workspaceId}
            and twin.active
            and twin.email = person.email
            and twin.id <> person.id
        )
      returning person.id
    `);

    const summary: OrgImportSummary = {
      units: unitCounts,
      people: peopleCounts,
      warnings: { ...plan.warnings },
      membersLinked: Array.from(linked).length,
      ...(access ? { access: await access(tx) } : {}),
    };
    await tx.insert(orgImports).values({
      workspaceId,
      actorId,
      source: plan.source,
      summary,
    });
    return summary;
  });
}
