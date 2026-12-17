"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";

import {
  translateCriterionLabel,
  translateEvaluationText,
  type EvaluationTranslator,
} from "@/lib/evaluation/evaluation-text";

/** Shows what the rules engine wrote about a candidate, stored in English, in the reader's language. */
export function useEvaluationText(): {
  sentence: (text: string) => string;
  criterion: (label: string) => string;
} {
  const t = useTranslations("features.evaluationText");
  return useMemo(() => {
    const translator = t as unknown as EvaluationTranslator;
    return {
      sentence: (text) => translateEvaluationText(text, translator),
      criterion: (label) => translateCriterionLabel(label, translator),
    };
  }, [t]);
}
