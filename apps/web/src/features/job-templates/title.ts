/**
 * Finding and comparing job titles written by different people and systems.
 * Client-safe.
 */

/** Lower case, no accents or punctuation, single spaces: for matching what someone types. */
export function foldTitle(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const CONNECTING_WORDS = new Set(
  "a as ao aos com da das de do dos e em na nas no nos o os ou para por and for in of the del el en la las los y".split(
    " ",
  ),
);

const LEVELS: Readonly<Record<string, string>> = { junior: "jr", pleno: "pl", senior: "sr" };

/** One folded word without its plural or gender ending. */
function wordKey(word: string): string {
  return (
    LEVELS[word] ??
    word
      .replace(/([cs])oes$/, "$1ao")
      .replace(/(?<=\w{3})s$/, "")
      .replace(/(?<=\w{5})[aeo]$/, "")
  );
}

/** The meaningful words of a title, in order, ready to compare. */
export function jobTitleWords(title: string | null | undefined): string[] {
  return foldTitle(title)
    .split(" ")
    .filter((word) => word && !CONNECTING_WORDS.has(word))
    .map(wordKey);
}

/**
 * Equal for two spellings of the same role: "CASHIER (A) JR" typed in one
 * system and "Cashier Júnior" in another. Words count in any order. Empty for
 * a title without words.
 */
export function jobTitleKey(title: string | null | undefined): string {
  return [...new Set(jobTitleWords(title))].sort().join(" ");
}
