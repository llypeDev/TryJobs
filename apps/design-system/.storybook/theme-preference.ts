import { THEME_STORAGE_KEY } from "../../web/src/lib/theme-bootstrap";

/**
 * The theme the reader already uses in TryJobs: the site is served from the
 * same address, so it can read the same stored choice. Without one, the
 * system's preference.
 */
export function preferredTheme(): "light" | "dark" {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Storage can be blocked; the system preference still answers.
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
