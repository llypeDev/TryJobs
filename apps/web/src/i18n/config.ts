import {
  defaultEmailLocale,
  isEmailLocale,
  supportedEmailLocales,
} from "@tryjobs/config/email-locale";

export const locales = supportedEmailLocales;
export type Locale = (typeof locales)[number];
/** Shown until someone picks another language. English is only the source catalog. */
export const defaultLocale: Locale = defaultEmailLocale;

export function isLocale(value: string): value is Locale {
  return isEmailLocale(value);
}

/** Each language's name in that language, for language pickers. */
export const localeNativeNames: Record<Locale, string> = {
  en: "English",
  es: "Español",
  "pt-BR": "Português (Brasil)",
  de: "Deutsch",
  fr: "Français",
  "nl-NL": "Nederlands",
};
