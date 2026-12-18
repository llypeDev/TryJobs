/**
 * Tags on the candidate portal's sign-in page (the pills under the company
 * name). A workspace can turn them off or write its own; with none written
 * they are the departments of its open jobs, then the built-in examples.
 */
export const MAX_PORTAL_LOGIN_TAGS = 6;
export const MAX_PORTAL_LOGIN_TAG_LENGTH = 40;

/** Trimmed, de-duplicated tags from a stored value or a comma-separated field. */
export function normalizePortalLoginTags(input: unknown): string[] {
  const raw = typeof input === "string" ? input.split(/[,\n]/) : Array.isArray(input) ? input : [];
  const tags: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const tag = item.trim().replace(/\s+/g, " ").slice(0, MAX_PORTAL_LOGIN_TAG_LENGTH).trim();
    if (!tag || tags.some((other) => other.toLowerCase() === tag.toLowerCase())) continue;
    tags.push(tag);
    if (tags.length === MAX_PORTAL_LOGIN_TAGS) break;
  }
  return tags;
}

export function resolvePortalLoginTags(input: {
  enabled: boolean;
  custom: unknown;
  departments: readonly string[];
  examples: readonly string[];
}): string[] {
  if (!input.enabled) return [];
  const custom = normalizePortalLoginTags(input.custom);
  if (custom.length > 0) return custom;
  return input.departments.length > 0 ? [...input.departments] : [...input.examples];
}
