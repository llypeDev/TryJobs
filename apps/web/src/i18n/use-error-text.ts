"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";

import { translateErrorText, type ErrorTranslator } from "./error-key";

/**
 * Translates an error that reaches the screen in English: one saved earlier by a
 * background job (automation runs, the email delivery log) or one returned as is.
 */
export function useErrorText(): (message: string) => string {
  const t = useTranslations("server.errors");
  return useCallback((message) => translateErrorText(message, t as unknown as ErrorTranslator), [t]);
}
