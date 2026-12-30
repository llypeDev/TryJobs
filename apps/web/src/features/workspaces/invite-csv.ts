/** What counts as an address in the invite sheet: typed, pasted or read from a file. */
export const INVITE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase();

const ROLE_HEADERS = ["role", "funcao"];
const NUMBER_HEADERS = ["employee number", "employee id", "matricula", "chapa"];
/** A sheet may open with a title or two before its header. */
const HEADER_WITHIN = 10;

export type InviteFileRow = {
  /** Empty, or not an address, only in a row that says whose it is by employee number. */
  email: string;
  /** The role the row names: empty when we do not know it, null when it names none. */
  role: string | null;
  /** Who the person is in the HR system. */
  employeeNumber: string | null;
};

/**
 * The people in an imported file: the email column, or the first one when there
 * is no header, the role each row names, by its name or its key, and the
 * employee number. A role we do not know, or one nobody can be invited to,
 * comes empty for someone to choose: falling back to another would hand out
 * access the file never asked for.
 */
export function invitesFromCsv(
  rows: readonly (readonly string[])[],
  roles: readonly { key: string; name: string }[],
  /** The column names on screen, which are the ones a file downloaded from here has. */
  headers: { email?: string; role?: string; employeeNumber?: string } = {},
): InviteFileRow[] {
  const emailHeader = fold(headers.email ?? "email");
  const roleHeaders = new Set([...ROLE_HEADERS, fold(headers.role ?? "")]);
  const numberHeaders = new Set([...NUMBER_HEADERS, fold(headers.employeeNumber ?? "")]);
  // A cell with nothing in it names no column.
  roleHeaders.delete("");
  numberHeaders.delete("");
  const columnsOf = (row: readonly string[]) => {
    const names = Array.from(row, (cell) => fold(cell ?? ""));
    return {
      email: names.findIndex(
        (name) => name === emailHeader || (name.includes("mail") && !name.includes("@")),
      ),
      role: names.findIndex((name) => roleHeaders.has(name)),
      number: names.findIndex((name) => numberHeaders.has(name)),
    };
  };
  const at = rows
    .slice(0, HEADER_WITHIN)
    .findIndex((row) => {
      const { email, number } = columnsOf(row);
      return email !== -1 || number !== -1;
    });
  const columns = at === -1 ? { email: 0, role: -1, number: -1 } : columnsOf(rows[at]!);
  const roleKeys = new Map([
    ...roles.map((role) => [fold(role.name), role.key] as const),
    ...roles.map((role) => [fold(role.key), role.key] as const),
  ]);
  return rows.slice(at + 1).flatMap((cells) => {
    const email = (cells[columns.email] ?? "").trim().toLowerCase();
    const employeeNumber = (cells[columns.number] ?? "").trim() || null;
    if (!employeeNumber && !INVITE_EMAIL_RE.test(email)) return [];
    const named = fold(cells[columns.role] ?? "");
    return [{ email, role: named ? (roleKeys.get(named) ?? "") : null, employeeNumber }];
  });
}
