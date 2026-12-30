import { orgLevelMatcher } from "@/features/org-chart/levels-shared";

/**
 * Suggests a role for a job title on the org chart: the role that lists it. The
 * most specific rule wins, as it does for the levels of the chart, and between
 * two just as specific the role listed first. Client safe. It is a suggestion:
 * whoever invites still picks the role, and picking it is what checks access.
 */
export function roleSuggester(
  roles: readonly { key: string; jobTitles: readonly string[] }[],
): (jobTitle: string | null) => string | null {
  const placeOf = orgLevelMatcher(roles.map((role) => ({ titles: role.jobTitles })));
  return (jobTitle) => {
    const index = placeOf(jobTitle);
    return index === null ? null : roles[index]!.key;
  };
}
