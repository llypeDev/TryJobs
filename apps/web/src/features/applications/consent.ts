import { translatorFor } from "@/i18n/translator";

/**
 * The privacy text a candidate sees with every application, and the text
 * recorded as their consent. One source for the hosted form, the embed widget,
 * the public API and the candidate portal, so `locale` must be the language the
 * form was shown in: the proof has to say what the person read.
 *
 * A workspace that configures its legal pages uses its own checkbox text. Until
 * then a minimal notice is shown; applying counts as agreeing to it.
 */
export function resolveApplicationConsentText(input: {
  legalConfigured: boolean | null | undefined;
  consentCheckboxText: string | null | undefined;
  locale: string | null | undefined;
}): string {
  const t = translatorFor(input.locale, "features.applications.applyForm.consent");
  if (!input.legalConfigured) return t("notice");
  return input.consentCheckboxText?.trim() || t("defaultText");
}
