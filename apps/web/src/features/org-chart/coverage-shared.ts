/**
 * The part of the org chart a member serves besides their own, as the members
 * page shows and edits it. Client safe.
 */

/** Entries one member can have: room for a lead who looks after every region one by one. */
export const ORG_COVERAGE_LIMIT = 100;

/**
 * Someone or somewhere a member can serve. A person stands for whatever they
 * answer for on the chart, and follows it as the chart changes; a unit stands
 * for itself and everything below it.
 */
export type OrgCoverageTarget = {
  kind: "person" | "unit";
  id: string;
  name: string;
  /** The employee number, or the unit's code. */
  externalId: string;
  /** What tells two with the same name apart: the job title, or the units above. */
  detail: string | null;
  /** Branches the person leads, or branches in the unit. */
  branches: number;
  /** People who report to the person, directly or through others, or who sit in the unit. */
  people: number;
};

export type OrgCoverageEntry = {
  id: string;
  /** Null when it is outside the part of the chart the viewer reaches. */
  target: OrgCoverageTarget | null;
  /** The person or unit is no longer on the chart, so the entry opens nothing new. */
  gone: boolean;
};

export type OrgCoverageFailureCode =
  | "notPermitted"
  | "memberNotFound"
  | "targetNotFound"
  | "tooMany";

export type OrgCoverageFailure = {
  ok: false;
  code: OrgCoverageFailureCode;
  /** A ready-to-show reason, when the refusal comes from the role ceiling. */
  message?: string;
};

export type OrgCoverageActionResult = { ok: true } | OrgCoverageFailure;

export type MemberCoverage = {
  ok: true;
  entries: OrgCoverageEntry[];
  /**
   * Who the member is on the chart. Undefined for a viewer who does not read
   * the whole chart: they are not told which account a person signs in with.
   */
  person?: { name: string; jobTitle: string | null; active: boolean } | null;
  /** Which jobs the member's role reaches. Only `unit` opens the jobs of the area they serve. */
  jobAccess: "all" | "unit" | "assigned";
  /** Why the viewer cannot change it, ready to show. Null when they can. */
  lockedReason: string | null;
};

/**
 * What the members list says about a member from the org chart. Of an account
 * that is suspended or inactive, only what they serve.
 */
export type MemberChartNote = {
  /** The people and units they serve, and whether that leaves them with nothing. Null when there is nothing to say. */
  area: {
    /** People and units they serve. */
    served: number;
    /** How many of those are no longer on the chart. */
    gone: number;
    /** Limited to their part of the chart, neither on it nor serving any of it: they see no job of any unit. */
    nowhere: boolean;
  } | null;
  /** They can sign in, but the person they are is no longer on the chart. */
  left: boolean;
  /** Their job title now suggests this role, and theirs is one that is given out by job title. */
  suggestedRole: string | null;
};

/** Whether a note asks for something to be done, and does not only say what the member serves. */
export const asksForReview = ({ area, left, suggestedRole }: MemberChartNote): boolean =>
  left || suggestedRole !== null || (area !== null && (area.gone > 0 || area.nowhere));
