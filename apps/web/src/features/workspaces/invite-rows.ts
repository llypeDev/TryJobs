import type { Invitee } from "@/features/org-chart/invitees-shared";
import { randomId } from "@/lib/utils";

import { INVITE_EMAIL_RE, type InviteFileRow } from "./invite-csv";

/** The list of people being invited, as the invite sheet edits it. Client safe. */

export type InviteRow = {
  id: string;
  email: string;
  /** Empty until someone picks one: a guess here is access handed out by accident. */
  role: string;
  /** Who they are on the org chart. Their account is linked to them when they accept. */
  person: Invitee | null;
  /** An employee number from a file that nobody on the chart has. */
  unknownNumber: string | null;
  /** Why the last send left the row behind. */
  refusal: string | null;
};

export function inviteRow(row: Partial<Omit<InviteRow, "id">> = {}): InviteRow {
  return {
    id: randomId(),
    email: "",
    role: "",
    person: null,
    unknownNumber: null,
    refusal: null,
    ...row,
  };
}

export const isBlankRow = (row: InviteRow): boolean =>
  !row.email.trim() && !row.person && !row.unknownNumber;

const emailOf = (row: InviteRow) => row.email.trim().toLowerCase();

export type InviteProblem = "unknownNumber" | "emailMissing" | "emailInvalid" | "emailRepeated";

/** What keeps each row from being sent. A row that is not here only lacks its role, if anything. */
export function inviteProblems(rows: readonly InviteRow[]): Map<string, InviteProblem> {
  const uses = new Map<string, number>();
  for (const row of rows) uses.set(emailOf(row), (uses.get(emailOf(row)) ?? 0) + 1);
  const problemOf = (row: InviteRow): InviteProblem | null => {
    const email = emailOf(row);
    if (row.unknownNumber) return "unknownNumber";
    if (!email) return "emailMissing";
    if (!INVITE_EMAIL_RE.test(email)) return "emailInvalid";
    return uses.get(email)! > 1 ? "emailRepeated" : null;
  };
  return new Map(
    rows.flatMap((row) => {
      const problem = isBlankRow(row) ? null : problemOf(row);
      return problem ? [[row.id, problem] as const] : [];
    }),
  );
}

/**
 * Adds people to the list, after its first `at` rows: the ones on screen, when
 * the list is too long to show whole. The blank row an empty list starts with
 * gives way to them.
 */
export function withRows(
  rows: readonly InviteRow[],
  added: readonly InviteRow[],
  at: number,
): InviteRow[] {
  if (added.length === 0) return [...rows];
  const base = rows.length === 1 && isBlankRow(rows[0]!) ? [] : rows;
  return [...base.slice(0, at), ...added, ...base.slice(at)];
}

/**
 * The people a file adds to the list, the ones that need attention first. Left
 * out, and counted: whoever has an account or an invitation, and whoever has no
 * address, so that a spreadsheet can be filled in and imported bit by bit.
 */
export function rowsFromFile(
  file: readonly InviteFileRow[],
  {
    listed,
    people,
    roles,
    defaultRole,
  }: {
    /** The rows on the list already. */
    listed: readonly InviteRow[];
    /** Who each employee number stands for. Null when there is no org chart to look them up on. */
    people: ReadonlyMap<string, Invitee> | null;
    /** Keys of the roles someone can be invited to. */
    roles: ReadonlySet<string>;
    /** For a person whose row names no role and whose job title suggests none. */
    defaultRole: string;
  },
): { rows: InviteRow[]; taken: number; noEmail: number } {
  const emails = new Set(listed.map(emailOf));
  const personIds = new Set(listed.flatMap((row) => row.person?.id ?? []));
  const rows: InviteRow[] = [];
  let taken = 0;
  let noEmail = 0;
  for (const { email: written, role, employeeNumber } of file) {
    const person = (employeeNumber && people?.get(employeeNumber)) || null;
    if (person?.taken) {
      taken += 1;
      continue;
    }
    const email = written || person?.email?.toLowerCase() || "";
    if (!email) {
      noEmail += 1;
      continue;
    }
    // The same person twice, or the same address for nobody in particular.
    if (person ? personIds.has(person.id) : emails.has(email)) continue;
    emails.add(email);
    if (person) personIds.add(person.id);
    const suggested = person?.role && roles.has(person.role) ? person.role : null;
    rows.push(
      inviteRow({
        email,
        role: role ?? suggested ?? defaultRole,
        person,
        unknownNumber: people && !person ? employeeNumber : null,
      }),
    );
  }
  const problems = inviteProblems([...listed, ...rows]);
  const needsLook = (row: InviteRow) => problems.has(row.id) || !row.role;
  return {
    rows: [...rows.filter(needsLook), ...rows.filter((row) => !needsLook(row))],
    taken,
    noEmail,
  };
}
