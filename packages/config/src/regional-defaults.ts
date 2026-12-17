/**
 * Regional defaults of the product, next to its default language in
 * `email-locale.ts`. They apply until someone picks another value and never
 * replace one that was saved. The single place to change them.
 */

/** ISO 4217 currency new jobs and offers start with, and the one shown for a salary saved without a currency. */
export const defaultCurrency = "BRL";

/** Pay period new jobs and offers start with: salaries are agreed per month in Brazil. */
export const defaultSalaryPeriod = "monthly";

/** IANA time zone of a workspace that has not chosen one in Settings > Company. */
export const defaultTimeZone = "America/Sao_Paulo";
