import "server-only";

import {
  and,
  asc,
  count,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  not,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { customRoles, db, invitation, orgPeople, orgUnits } from "@tryjobs/db";

import { BUILTIN_ROLES } from "@/features/workspaces/permissions";
import { roleSuggester } from "@/features/workspaces/role-titles";

import {
  INVITEE_LOOKUP_LIMIT,
  employeeNumberKey,
  type InviteChart,
  type Invitee,
} from "./invitees-shared";
import { wholeChartReach } from "./reach";
import { branchesByPath } from "./unit-places";
import { escapeLike } from "./unit-search";

/**
 * People of the org chart to invite: who they are, the role their job title
 * suggests and whether they can sign in already. For members who invite and
 * read the whole chart. Anyone else invites by email alone, as without a chart.
 */

const SEARCH_LIMIT = 20;

/** An invitation that has not been answered, late ones included: those are sent again, not made again. */
const invited = () =>
  exists(
    db
      .select({ id: invitation.id })
      .from(invitation)
      .where(and(eq(invitation.orgPersonId, orgPeople.id), eq(invitation.status, "pending"))),
  );

const takenBy = (row: { memberId: string | null; invited: boolean }): Invitee["taken"] =>
  row.memberId ? "member" : row.invited ? "invited" : null;

/** Suggests a role for a job title, the roles taken in the order the screen lists them. */
async function suggesterFor(workspaceId: string) {
  const rows = await db
    .select({ key: customRoles.key, jobTitles: customRoles.jobTitles })
    .from(customRoles)
    .where(eq(customRoles.workspaceId, workspaceId))
    .orderBy(asc(customRoles.name));
  const place = (key: string) => {
    const at = (BUILTIN_ROLES as readonly string[]).indexOf(key);
    return at === -1 ? BUILTIN_ROLES.length : at;
  };
  return roleSuggester(
    rows.filter((row) => row.key !== "owner").sort((a, b) => place(a.key) - place(b.key)),
  );
}

async function readInvitees(
  workspaceId: string,
  where: SQL | undefined,
  limit: number,
): Promise<Invitee[]> {
  const [rows, suggest] = await Promise.all([
    db
      .select({
        id: orgPeople.id,
        employeeNumber: orgPeople.externalId,
        name: orgPeople.name,
        jobTitle: orgPeople.jobTitle,
        email: orgPeople.email,
        memberId: orgPeople.memberId,
        invited: sql<boolean>`${invited()}`,
        unitId: orgPeople.unitId,
        unitName: orgUnits.name,
        unitPath: orgUnits.path,
      })
      .from(orgPeople)
      .leftJoin(orgUnits, eq(orgUnits.id, orgPeople.unitId))
      .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.active, true), where))
      .orderBy(asc(orgPeople.name), asc(orgPeople.externalId))
      .limit(limit),
    suggesterFor(workspaceId),
  ]);
  const branches = await branchesByPath(
    workspaceId,
    rows.map((row) => row.unitPath),
  );
  return rows.map((row) => {
    const branch = row.unitPath ? branches.get(row.unitPath) : undefined;
    return {
      id: row.id,
      employeeNumber: row.employeeNumber,
      name: row.name,
      jobTitle: row.jobTitle,
      place: [branch?.name, branch?.id === row.unitId ? null : row.unitName].filter(
        (name): name is string => Boolean(name),
      ),
      email: row.email,
      role: suggest(row.jobTitle),
      taken: takenBy(row),
    };
  });
}

/** The people some invitations are for, by id. Whoever is not on the chart, or not the caller's to invite, is left out. */
export async function invitedPeople(
  ids: readonly string[],
): Promise<Map<string, Pick<Invitee, "id" | "name" | "taken">>> {
  const reach = ids.length > 0 ? await wholeChartReach("members:invite") : null;
  if (!reach) return new Map();
  const rows = await db
    .select({
      id: orgPeople.id,
      name: orgPeople.name,
      memberId: orgPeople.memberId,
      invited: sql<boolean>`${invited()}`,
    })
    .from(orgPeople)
    .where(
      and(
        eq(orgPeople.workspaceId, reach.workspaceId),
        eq(orgPeople.active, true),
        inArray(orgPeople.id, [...ids]),
      ),
    );
  return new Map(rows.map((row) => [row.id, { id: row.id, name: row.name, taken: takenBy(row) }]));
}

/** Who each pending invitation is for, by invitation, when it was sent to someone on the chart. */
export async function listInvitedNames(): Promise<Map<string, string>> {
  const reach = await wholeChartReach("members:invite");
  if (!reach) return new Map();
  const rows = await db
    .select({ id: invitation.id, name: orgPeople.name })
    .from(invitation)
    .innerJoin(orgPeople, eq(orgPeople.id, invitation.orgPersonId))
    .where(
      and(eq(invitation.organizationId, reach.workspaceId), eq(invitation.status, "pending")),
    );
  return new Map(rows.map((row) => [row.id, row.name]));
}

const waiting = () => and(isNull(orgPeople.memberId), not(invited()));

/** The job titles of the people waiting for an account, with the role each suggests. */
async function waitingTitles(workspaceId: string) {
  const [rows, suggest] = await Promise.all([
    db
      .select({ title: orgPeople.jobTitle, people: count() })
      .from(orgPeople)
      .where(and(eq(orgPeople.workspaceId, workspaceId), eq(orgPeople.active, true), waiting()))
      .groupBy(orgPeople.jobTitle),
    suggesterFor(workspaceId),
  ]);
  return rows.flatMap(({ title, people }) => {
    const role = suggest(title);
    return title && role ? [{ title, people, role }] : [];
  });
}

/**
 * What the invite sheet needs from the chart. Null when the member may not
 * invite from it, or there is nobody on it.
 */
export async function getInviteChart(): Promise<InviteChart | null> {
  const reach = await wholeChartReach("members:invite");
  if (!reach) return null;
  const [[anyone], titles] = await Promise.all([
    db
      .select({ id: orgPeople.id })
      .from(orgPeople)
      .where(and(eq(orgPeople.workspaceId, reach.workspaceId), eq(orgPeople.active, true)))
      .limit(1),
    waitingTitles(reach.workspaceId),
  ]);
  if (!anyone) return null;
  const byRole = new Map<string, number>();
  for (const { role, people } of titles) byRole.set(role, (byRole.get(role) ?? 0) + people);
  return {
    waiting: Array.from(byRole, ([role, people]) => ({ role, people })).sort(
      (a, b) => b.people - a.people,
    ),
  };
}

/** People by name, job title or employee number, whether or not they can be invited. */
export async function searchInvitees(query: string): Promise<Invitee[]> {
  const reach = await wholeChartReach("members:invite");
  const term = query.trim().slice(0, 100);
  if (!reach || term.length < 2) return [];
  const pattern = `%${escapeLike(term)}%`;
  return readInvitees(
    reach.workspaceId,
    or(
      ilike(orgPeople.name, pattern),
      ilike(orgPeople.jobTitle, pattern),
      ilike(orgPeople.externalId, pattern),
    ),
    SEARCH_LIMIT,
  );
}

/** Who each employee number stands for. A number that is nobody's, or could be two people's, is left out. */
export async function findInvitees(numbers: readonly string[]): Promise<Map<string, Invitee>> {
  const reach = await wholeChartReach("members:invite");
  const asked = numbers.slice(0, INVITEE_LOOKUP_LIMIT);
  if (!reach || asked.length === 0) return new Map();
  const keys = [...new Set(asked.map(employeeNumberKey))];
  const people = await readInvitees(
    reach.workspaceId,
    sql`regexp_replace(lower(${orgPeople.externalId}), '^0+(?=.)', '') in (${sql.join(
      keys.map((key) => sql`${key}`),
      sql`, `,
    )})`,
    INVITEE_LOOKUP_LIMIT * 2,
  );
  const byKey = Map.groupBy(people, (person) => employeeNumberKey(person.employeeNumber));
  return new Map(
    asked.flatMap((number) => {
      const matches = byKey.get(employeeNumberKey(number)) ?? [];
      const person =
        matches.find((match) => match.employeeNumber === number.trim()) ??
        (matches.length === 1 ? matches[0] : undefined);
      return person ? [[number, person] as const] : [];
    }),
  );
}

/** Everyone waiting for an account whose job title suggests this role, to be listed in a spreadsheet. */
export async function listWaitingInvitees(roleKey: string): Promise<Invitee[]> {
  const reach = await wholeChartReach("members:invite");
  if (!reach) return [];
  const titles = (await waitingTitles(reach.workspaceId))
    .filter(({ role }) => role === roleKey)
    .map(({ title }) => title);
  if (titles.length === 0) return [];
  return readInvitees(
    reach.workspaceId,
    and(inArray(orgPeople.jobTitle, titles), waiting()),
    INVITEE_LOOKUP_LIMIT * 10,
  );
}
