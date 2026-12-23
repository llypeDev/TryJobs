/**
 * A readable name for someone known only by an email address:
 * "maria.souza+vagas@example.com" becomes Maria Souza. The last name is empty
 * when the address holds a single word. Recruiters correct it on the profile.
 */
export function nameFromEmail(email: string): { firstName: string; lastName: string } {
  const mailbox = email.split("@")[0]!.split("+")[0]!;
  const words = mailbox
    .split(/[._\-\d]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return { firstName: words[0] ?? mailbox, lastName: words.slice(1).join(" ") };
}
