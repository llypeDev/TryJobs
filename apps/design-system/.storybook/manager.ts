import { GLOBALS_UPDATED, SET_GLOBALS } from "storybook/internal/core-events";
import { addons } from "storybook/manager-api";

import { darkSidebarTheme, lightTheme } from "./theme";

type Globals = { globals: Record<string, unknown> };

function applyTheme({ globals }: Globals) {
  addons.setConfig({ theme: globals.theme === "dark" ? darkSidebarTheme : lightTheme });
}

addons.setConfig({ theme: lightTheme, sidebar: { showRoots: true } });

// The sidebar and the toolbar follow the theme switch too.
addons.register("tryjobs/theme", () => {
  const channel = addons.getChannel();
  channel.on(SET_GLOBALS, applyTheme);
  channel.on(GLOBALS_UPDATED, applyTheme);
});
