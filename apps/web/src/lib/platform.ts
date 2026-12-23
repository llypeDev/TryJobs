import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const onApple = () => /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Whether shortcuts are pressed with ⌘ here. False on the server and in the
 * first client render, so a hint never causes a hydration mismatch.
 */
export function useIsMac(): boolean {
  return useSyncExternalStore(subscribe, onApple, () => false);
}

/** How a shortcut with the command key is written: "⌘K" on a Mac, "Ctrl K" elsewhere. */
export function commandChord(key: string, isMac: boolean): string {
  return isMac ? `⌘${key}` : `Ctrl ${key}`;
}

/** {@link commandChord} for the device in use. */
export function useCommandChord(key: string): string {
  return commandChord(key, useIsMac());
}
