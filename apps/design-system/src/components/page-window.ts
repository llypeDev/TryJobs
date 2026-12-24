/**
 * The page numbers to show, with `null` where numbers were skipped: first,
 * last, and the current one with its neighbors. The result always has the same
 * length for a given total, so the buttons do not move under the pointer.
 */
export function pageWindow(current: number, total: number): Array<number | null> {
  if (total <= 7) return Array.from({ length: Math.max(total, 0) }, (_, index) => index + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, null, total];
  if (current >= total - 3) return [1, null, total - 4, total - 3, total - 2, total - 1, total];
  return [1, null, current - 1, current, current + 1, null, total];
}
