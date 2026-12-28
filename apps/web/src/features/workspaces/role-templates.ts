import type { Permission, RoleScope } from "./permissions";

/**
 * Starting points for a new role, for a company that hires across many
 * branches. Picking one fills in the role editor, and the role created from it
 * has no tie to the template afterwards: changing a template here changes no
 * role that exists.
 *
 * All of them are limited to the member's part of the org chart, so none can
 * read the reports or approve requisitions, which ask for access to every job.
 * Names and descriptions are under `features.workspaces.roleTemplates.<id>`.
 */
export const ROLE_TEMPLATE_IDS = [
  "store_manager",
  "site_manager",
  "hr_partner",
  "hr_partner_lead",
  "site_recruiter",
] as const;

export type RoleTemplateId = (typeof ROLE_TEMPLATE_IDS)[number];

export const roleTemplateScope = (): RoleScope => ({
  jobAccess: "unit",
  departments: [],
  regions: [],
});

/** What everyone who follows hiring in their part of the chart does. */
const FOLLOWS_HIRING: Permission[] = [
  "jobs:view",
  "requisitions:view",
  "candidates:view",
  "collab:write",
  "interviews:feedback",
  "tasks:read",
  "tasks:write",
  "documents:read",
  "org_chart:view",
  "org_tags:apply",
];

const HR_PARTNER: Permission[] = [
  ...FOLLOWS_HIRING,
  "confidential_jobs:view",
  "candidates:move",
  "candidates:reject",
];

export const ROLE_TEMPLATES: Record<RoleTemplateId, readonly Permission[]> = {
  // Asks for people, screens and interviews for their own store.
  store_manager: [
    ...FOLLOWS_HIRING,
    "jobs:create",
    "jobs:edit",
    "requisitions:request",
    "candidates:move",
    "candidates:reject",
    "interviews:manage",
  ],
  // Asks for people and follows along: recruiters run the pipeline.
  site_manager: [...FOLLOWS_HIRING, "jobs:create", "jobs:edit", "requisitions:request"],
  hr_partner: HR_PARTNER,
  // Strictly above the HR partner, which is what lets them set the partner's area.
  hr_partner_lead: [...HR_PARTNER, "members:read", "org_coverage:manage"],
  // The recruiter's work without the settings that are shared by the whole company.
  site_recruiter: [
    ...FOLLOWS_HIRING,
    "jobs:create",
    "jobs:edit",
    "jobs:publish",
    "hiring_team:manage",
    "requisitions:request",
    "candidates:edit",
    "candidates:reject",
    "candidates:export",
    "candidates:move",
    "interviews:manage",
    "offers:manage",
    "offers:decide",
    "documents:manage",
    "documents:share",
    "members:read",
  ],
};
