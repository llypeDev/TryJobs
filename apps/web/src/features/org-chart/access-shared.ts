/** What a load of the org chart would do to accounts, as shown before it is made. Client safe. */

export type PersonLine = { name: string; jobTitle: string | null };

export type LoadAccessReview = {
  /** Not in the load, and able to sign in today. */
  leaving: PersonLine[];
  /** Suspended by an earlier load, and in this one. */
  returning: PersonLine[];
  /** Would change, but not at the hands of whoever is loading: themself, or a role not below theirs. */
  locked: PersonLine[];
  /** Not in the load, with an invitation waiting. */
  invitations: PersonLine[];
  /** The load leaves out so many people that it may be only part of the company. */
  incomplete: boolean;
};
