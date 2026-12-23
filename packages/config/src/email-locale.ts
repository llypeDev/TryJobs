export const supportedEmailLocales = [
  "en",
  "es",
  "pt-BR",
  "de",
  "fr",
  "nl-NL",
] as const;

export type EmailLocale = (typeof supportedEmailLocales)[number];

/**
 * The language of the product: pages, emails and background work use it until a
 * person picks another one. The single place to change it, together with the
 * names stored as data, which are written in it: `BUILT_IN_STAGE_NAMES`
 * (`packages/db/src/stage-kind.ts`) and `DEFAULT_REJECTION_REASONS`
 * (`apps/web/src/features/rejection-reasons/shared.ts`).
 */
export const defaultEmailLocale: EmailLocale = "pt-BR";

/** Normalize a saved or externally supplied locale without guessing. */
export function normalizeEmailLocale(value: unknown): EmailLocale | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return (
    supportedEmailLocales.find(
      (locale) => locale.toLowerCase() === normalized,
    ) ?? null
  );
}

/** Missing and unsupported preferences use the product's default language until the recipient chooses one. */
export function resolveEmailLocale(value: unknown): EmailLocale {
  return normalizeEmailLocale(value) ?? defaultEmailLocale;
}

/** Check canonical tags when validating values written to persistent storage. */
export function isEmailLocale(value: unknown): value is EmailLocale {
  return (
    typeof value === "string" &&
    (supportedEmailLocales as readonly string[]).includes(value)
  );
}
