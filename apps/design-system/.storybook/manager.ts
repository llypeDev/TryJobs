import { GLOBALS_UPDATED, SET_GLOBALS } from "storybook/internal/core-events";
import { addons } from "storybook/manager-api";

import { darkSidebarTheme, lightTheme } from "./theme";
import { preferredTheme } from "./theme-preference";

type Globals = { globals: Record<string, unknown> };

const sidebarTheme = (theme: unknown) => (theme === "dark" ? darkSidebarTheme : lightTheme);

function applyTheme({ globals }: Globals) {
  addons.setConfig({ theme: sidebarTheme(globals.theme) });
}

addons.setConfig({ theme: sidebarTheme(preferredTheme()), sidebar: { showRoots: true } });

// The sidebar and the toolbar follow the theme switch too.
addons.register("tryjobs/theme", () => {
  const channel = addons.getChannel();
  channel.on(SET_GLOBALS, applyTheme);
  channel.on(GLOBALS_UPDATED, applyTheme);
});
