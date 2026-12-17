import { useMemo } from "react";
import { useTranslations } from "next-intl";

/** Starting title and body of a "generate document" step, in the reader's language. */
export function useDocumentDefaults(): { title: string; body: string } {
  const t = useTranslations("labels.documents.generated");
  return useMemo(
    () => ({ title: t("title"), body: `${t("greeting", { candidate: "{{candidate_full_name}}" })}\n\n` }),
    [t],
  );
}
