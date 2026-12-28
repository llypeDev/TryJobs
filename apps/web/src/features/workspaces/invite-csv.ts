/** What counts as an address in the invite sheet: typed, pasted or read from a file. */
export const INVITE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase();

const ROLE_HEADERS = new Set(["role", "funcao"]);

/**
 * The people in an imported file: the email column, or the first one when there
 * is no header, and the role each row names, by its name or its key. A row that
 * names no role gets `defaultRole`. A row that names a role we do not know, or
 * one nobody can be invited to, gets none: falling back to another role would
 * hand out access the file never asked for.
 */
export function invitesFromCsv(
  rows: readonly (readonly string[])[],
  roles: readonly { key: string; name: string }[],
  defaultRole: string,
): { email: string; role: string }[] {
  const header = (rows[0] ?? []).map(fold);
  const emailColumn = header.findIndex((name) => name.includes("mail"));
  const hasHeader = emailColumn !== -1;
  const roleColumn = hasHeader ? header.findIndex((name) => ROLE_HEADERS.has(name)) : -1;
  const roleKeys = new Map([
    ...roles.map((role) => [fold(role.name), role.key] as const),
    ...roles.map((role) => [fold(role.key), role.key] as const),
  ]);
  return rows.slice(hasHeader ? 1 : 0).flatMap((cells) => {
    const email = (cells[hasHeader ? emailColumn : 0] ?? "").trim().toLowerCase();
    if (!INVITE_EMAIL_RE.test(email)) return [];
    const named = roleColumn === -1 ? "" : fold(cells[roleColumn] ?? "");
    return [{ email, role: named ? (roleKeys.get(named) ?? "") : defaultRole }];
  });
}
