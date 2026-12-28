/** Client-safe limits of the Pandapé template import. */

/** Roles one request reads: about 40 calls to Pandapé, a few seconds. */
export const MAX_ROLES_PER_READ = 10;
/** Templates one request creates. */
export const MAX_TEMPLATES_PER_IMPORT = 20;
/** Most roles one import takes. */
export const MAX_PANDAPE_ROLES = 500;

/** How far back, in months, a process still says what the company hires for. */
export const USE_PERIODS = { months12: 12, months24: 24, any: null } as const;
export type UsePeriod = keyof typeof USE_PERIODS;

export function usedWithin(lastUsedAt: string | null, period: UsePeriod, now: Date = new Date()): boolean {
  const months = USE_PERIODS[period];
  if (months === null) return true;
  if (!lastUsedAt) return false;
  const since = new Date(now);
  since.setMonth(since.getMonth() - months);
  return new Date(lastUsedAt) >= since;
}

type SelectableRole = {
  source: "model" | "process";
  lastUsedAt: string | null;
  hasModel: boolean;
  inLibrary: boolean;
  templateId: string | null;
};

/** The library, or a Pandapé model, already describes this role. */
export function isRoleCovered(role: Pick<SelectableRole, "hasModel" | "inLibrary" | "templateId">): boolean {
  return role.templateId !== null || role.inLibrary || role.hasModel;
}

/** What the import proposes: every model still missing, and the roles hired for in the last year. */
export function isRoleSuggested(role: SelectableRole, now?: Date): boolean {
  return !isRoleCovered(role) && (role.source === "model" || usedWithin(role.lastUsedAt, "months12", now));
}
