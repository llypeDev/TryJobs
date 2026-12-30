/** People of the org chart to invite, as the invite sheet works with them. Client safe. */

/** Employee numbers looked up at once: the most rows one file can bring. */
export const INVITEE_LOOKUP_LIMIT = 1000;

export type Invitee = {
  id: string;
  /** Their id in the HR system, which is how a spreadsheet names them. */
  employeeNumber: string;
  name: string;
  jobTitle: string | null;
  /** Where they sit: the branch, then the unit. */
  place: string[];
  /** Their address on the chart, when the load brings one. */
  email: string | null;
  /** The role their job title suggests. */
  role: string | null;
  /** Why there is nobody to invite: they have an account, or an invitation is waiting. */
  taken: "member" | "invited" | null;
};

/** People whose job title suggests a role and who have neither an account nor an invitation. */
export type WaitingForRole = { role: string; people: number };

/** What the invite sheet knows of the chart when it opens. */
export type InviteChart = { waiting: WaitingForRole[] };

/**
 * How two spellings of one employee number are compared: a spreadsheet takes
 * the zeros off the front of a number.
 */
export const employeeNumberKey = (value: string): string =>
  value.trim().toLowerCase().replace(/^0+(?=.)/, "");
