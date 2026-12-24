import { messagesFor } from "@/i18n/catalogs";
import { defaultLocale, locales, type Locale } from "@/i18n/config";

/**
 * The embed widget's interface text (`labels.careerPage.widget`) in the
 * career site's language. Sent raw with the public jobs API responses; the
 * widget substitutes `{title}` itself.
 */
export function embedWidgetStrings(locale: Locale): Record<string, string> {
  const messages = messagesFor(locale) as {
    labels?: { careerPage?: { widget?: Record<string, string> } };
  };
  return { ...(messages.labels?.careerPage?.widget ?? {}) };
}

/** What the widget may have to say before the API answers, or without it. */
const BOOT_KEYS = ["loadingRoles", "loadingRole", "rolesUnavailable", "roleUnavailable"];

/**
 * That text in every language, shipped inside the widget: until the API answers
 * it knows only the language of the page it is on.
 */
export function embedWidgetBootText(): {
  language: Locale;
  text: Record<string, Record<string, string>>;
} {
  return {
    language: defaultLocale,
    text: Object.fromEntries(
      locales.map((locale) => {
        const strings = embedWidgetStrings(locale);
        return [locale, Object.fromEntries(BOOT_KEYS.map((key) => [key, strings[key] ?? ""]))];
      }),
    ),
  };
}
