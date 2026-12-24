import { spring } from "motion";

/**
 * A spring as CSS: the `linear()` curve and the time it takes to settle, so a
 * system without Motion moves the same way.
 */
export function springToCss(physics) {
  const [, duration, curve] = spring({ keyframes: [0, 1], ...physics }).toString().match(/^(\d+ms) (linear\(.+\))$/);
  return { duration, curve };
}
