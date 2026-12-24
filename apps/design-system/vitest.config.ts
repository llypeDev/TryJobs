import path from "node:path";

import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright, type PlaywrightProviderOptions } from "@vitest/browser-playwright";
import { defineConfig, type TestProjectInlineConfiguration } from "vitest/config";

/**
 * Every story is a test: it has to render in a real browser, finish its `play`
 * steps and pass the accessibility rules. The stories run once per theme, and
 * the animations once more with reduced motion on.
 */
function stories(name: string, theme: "light" | "dark", options: { tags?: string[]; context?: PlaywrightProviderOptions["contextOptions"] } = {}) {
  return {
    extends: true,
    plugins: [
      storybookTest({
        configDir: path.join(import.meta.dirname, ".storybook"),
        initialGlobals: { theme },
        tags: { include: options.tags ?? ["test"] },
      }),
    ],
    test: {
      name,
      browser: {
        enabled: true,
        headless: true,
        screenshotFailures: false,
        provider: playwright({ contextOptions: { locale: "pt-BR", ...options.context } }),
        instances: [{ browser: "chromium" }],
      },
    },
  } satisfies TestProjectInlineConfiguration;
}

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", environment: "node", include: ["src/**/*.test.ts"] } },
      stories("light", "light"),
      stories("dark", "dark"),
      stories("reduced-motion", "light", { tags: ["motion"], context: { reducedMotion: "reduce" } }),
    ],
  },
});
