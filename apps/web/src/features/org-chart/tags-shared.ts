import { z } from "zod";

/**
 * People tags: marks the workspace gives to people on the org chart. Client
 * safe: the rules here are shared by the actions, the screens and the tests.
 */

/** How a tag is tinted. The names are the status-pill tones. */
export const ORG_TAG_TONES = ["neutral", "success", "warning", "danger", "accent"] as const;
export type OrgTagTone = (typeof ORG_TAG_TONES)[number];

export function isOrgTagTone(value: unknown): value is OrgTagTone {
  return typeof value === "string" && (ORG_TAG_TONES as readonly string[]).includes(value);
}

/** Tags one person can carry at once. */
export const ORG_PERSON_TAG_LIMIT = 10;
/** Tags a workspace can define, archived ones included. */
export const ORG_TAG_CATALOG_LIMIT = 100;

export type OrgTagOption = {
  id: string;
  name: string;
  description: string | null;
  tone: OrgTagTone;
  /** Archived tags can no longer be given; people who carry one keep it. */
  archived: boolean;
};

export type OrgTagCatalogRow = OrgTagOption & {
  /** Active people who carry the tag. */
  peopleCount: number;
};

export const orgTagInputSchema = z.object({
  name: z.string().trim().min(1).max(40),
  description: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((value) => (value ? value : null)),
  tone: z.enum(ORG_TAG_TONES),
});
export type OrgTagInput = z.infer<typeof orgTagInputSchema>;

export const ORG_TAG_FAILURE_CODES = [
  "notPermitted",
  "invalidInput",
  "nameTaken",
  "tagNotFound",
  "personNotFound",
  "tooManyTags",
  "catalogFull",
] as const;
export type OrgTagFailureCode = (typeof ORG_TAG_FAILURE_CODES)[number];

export type OrgTagActionResult = { ok: true } | { ok: false; code: OrgTagFailureCode };
