import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";

import { careerSiteLocaleForPath } from "@/features/career-page/site-locale";
import { REQUEST_PATHNAME_HEADER } from "@/lib/proxy-routes";

import { defaultLocale, isLocale, type Locale } from "./config";
import { messagesFor } from "./catalogs";

export default getRequestConfig(async () => {
  const requestHeaders = await headers();
  // A public career page (board, job, apply and legal pages) renders in the
  // language its recruiter chose for the career site, for every visitor:
  // chrome, labels, validation, <html lang> and the cookie banner included.
  const careerLocale = await careerSiteLocaleForPath(requestHeaders.get(REQUEST_PATHNAME_HEADER));
  if (careerLocale) return { locale: careerLocale, messages: messagesFor(careerLocale) };

  const preference = (await cookies()).get("tryjobs_locale")?.value;
  // The language the person picked, otherwise the product's default. The browser's
  // Accept-Language is ignored on purpose: an English browser in Brazil still gets
  // Portuguese.
  const locale: Locale = preference && isLocale(preference) ? preference : defaultLocale;
  return { locale, messages: messagesFor(locale) };
});
