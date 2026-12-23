/**
 * A branch's name without its company's name in front. HR systems often repeat
 * the company on every branch ("Example Retail Ltd - Springfield"), which leaves
 * no room on a card for the part that tells one branch from another.
 *
 * Only letters and digits are compared, so "EXAMPLE-RETAIL LTD." and "Example
 * Retail Ltd" are the same company. A branch named exactly like its company, or
 * whose name merely starts with the same letters, is left as it is.
 */
export function shortBranchName(branch: string, company: string | null): string {
  const prefix = company ? letters(company) : "";
  if (!prefix) return branch;
  let read = "";
  let end = -1;
  for (let index = 0; index < branch.length; index += 1) {
    read += letters(branch[index]!);
    if (read.length < prefix.length) continue;
    if (read === prefix) end = index + 1;
    break;
  }
  if (end < 0) return branch;
  const rest = branch.slice(end);
  // A letter right after the company's name means the word goes on.
  if (/^[\p{L}\p{N}]/u.test(rest)) return branch;
  return rest.replace(/^[^\p{L}\p{N}]+/u, "").trim() || branch;
}

function letters(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();
}
