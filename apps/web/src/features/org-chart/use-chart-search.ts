"use client";

import { useEffect, useState } from "react";

/** Shorter terms match too much of a large chart to be worth asking for. */
const MIN_TERM = 2;
const PAUSE_MS = 250;

/**
 * A search box over the org chart that answers while the person types: it waits
 * for a pause, drops an answer that a newer term overtook, and keeps the last
 * list on screen until the next one arrives. `search` must be stable between
 * renders, which a server action is.
 */
export function useChartSearch<T>(search: (term: string) => Promise<T[]>) {
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<{ term: string; items: T[] }>({ term: "", items: [] });
  const term = query.trim();
  const ready = term.length >= MIN_TERM;

  useEffect(() => {
    if (!ready) return;
    let overtaken = false;
    const timer = setTimeout(() => {
      void search(term)
        .catch(() => [])
        .then((items: T[]) => {
          if (!overtaken) setAnswer({ term, items });
        });
    }, PAUSE_MS);
    return () => {
      overtaken = true;
      clearTimeout(timer);
    };
  }, [term, ready, search]);

  // A term that continues the last one, or steps back from it, still shows the
  // last list. Any other term starts clean.
  const related =
    answer.term !== "" && (term.startsWith(answer.term) || answer.term.startsWith(term));
  return {
    query,
    setQuery,
    results: ready && related ? answer.items : [],
    status: !ready
      ? ("tooShort" as const)
      : answer.term === term
        ? ("answered" as const)
        : ("searching" as const),
  };
}
