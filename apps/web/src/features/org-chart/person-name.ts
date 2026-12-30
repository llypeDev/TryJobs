/** Words that join the parts of a name, written small: Maria de Lourdes dos Santos e Silva. */
const JOINING = new Set(["da", "das", "de", "del", "di", "do", "dos", "e"]);

/**
 * A name as its owner writes it, when the HR system stores it all in capitals.
 * Any other name is only trimmed: someone chose how it is written.
 */
export function readableName(name: string): string {
  const words = name.trim().split(/\s+/);
  const trimmed = words.join(" ");
  if (trimmed !== trimmed.toUpperCase()) return trimmed;
  return words
    .map((word, at) => {
      const small = word.toLowerCase();
      if (at > 0 && JOINING.has(small)) return small;
      return small.replace(/(^|[-'’])\p{L}/gu, (start) => start.toUpperCase());
    })
    .join(" ");
}
