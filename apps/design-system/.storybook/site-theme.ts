import { useSyncExternalStore } from "react";
import { UPDATE_GLOBALS } from "storybook/internal/core-events";
import { addons } from "storybook/preview-api";

import { preferredTheme } from "./theme-preference";

export type SiteTheme = "light" | "dark";

/**
 * The light or dark choice, shared by stories and documentation pages.
 *
 * Examples such as dialogs run in a frame of their own inside a page, and
 * Storybook does not pass the toolbar choice down to them. Those frames follow
 * the page around them; every other frame follows the toolbar, which starts in
 * the theme the reader uses in TryJobs.
 */
const root = document.documentElement;
const listeners = new Set<() => void>();
let current: SiteTheme = "light";

function apply(theme: SiteTheme) {
  current = theme;
  root.lang = "pt-BR";
  root.classList.remove("light", "dark");
  root.classList.add(theme);
  root.style.colorScheme = theme;
  for (const listener of listeners) listener();
}

/** The page around this frame, when this frame is an example inside a page. */
function surroundingPage(): HTMLElement | null {
  try {
    const frame = window.frameElement;
    return frame && frame.id !== "storybook-preview-iframe" ? window.parent.document.documentElement : null;
  } catch {
    return null;
  }
}

const page = surroundingPage();
if (page) {
  const follow = () => apply(page.classList.contains("dark") ? "dark" : "light");
  follow();
  new MutationObserver(follow).observe(page, { attributes: true, attributeFilter: ["class"] });
} else {
  const globals = new URLSearchParams(window.location.search).get("globals") ?? "";
  const [, chosen] = globals.match(/(?:^|;)theme:(light|dark)(?:;|$)/) ?? [];
  apply(chosen ? (chosen as SiteTheme) : preferredTheme());
  void addons.ready().then((channel) => {
    // Not GLOBALS_UPDATED: the frames inside a page send that one up to it.
    channel.on(UPDATE_GLOBALS, ({ globals: changed }: { globals: Record<string, unknown> }) => {
      if (changed.theme) apply(changed.theme === "dark" ? "dark" : "light");
    });
  });
}

/** Fixes the theme where there is no toolbar to choose it, as in the tests. */
export function pinTheme(theme: SiteTheme) {
  if (theme !== current || !root.classList.contains(theme)) apply(theme);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSiteTheme(): SiteTheme {
  return useSyncExternalStore(subscribe, () => current);
}
