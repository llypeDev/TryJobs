import type { Decorator, Preview } from "@storybook/nextjs-vite";
import { NextIntlClientProvider } from "next-intl";

import { ThemeProvider } from "@/components/ThemeProvider";
import { TooltipProvider } from "@/components/ui/tooltip";

import { labels, ui } from "../../web/messages/pt-BR.json";
import { ComponentPage, ThemedDocsContainer } from "./docs";
import "./preview.css";
import { watchMovement } from "./reduced-motion";
import { pinTheme, useSiteTheme } from "./site-theme";
import { preferredTheme } from "./theme-preference";

/** The test runner has no toolbar: each project fixes the theme it checks. */
const inTests = "__vitest_browser__" in globalThis;
const reducedMotion = inTests && matchMedia("(prefers-reduced-motion: reduce)").matches;
let stopWatching: ReturnType<typeof watchMovement> | undefined;

/** Waits for every animation that ends, for at most three seconds. */
async function settled() {
  const deadline = performance.now() + 3000;
  const running = () => document.getAnimations().some((animation) => animation.playState === "running" && animation.effect?.getComputedTiming().endTime !== Infinity);
  while (running() && performance.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
}

const withProduct: Decorator = (Story, { globals }) => {
  if (inTests) pinTheme(globals.theme === "dark" ? "dark" : "light");
  const theme = useSiteTheme();
  return (
    <NextIntlClientProvider locale="pt-BR" timeZone="America/Sao_Paulo" messages={{ ui, labels }}>
      <ThemeProvider forcedTheme={theme}>
        <TooltipProvider>
          <Story />
        </TooltipProvider>
      </ThemeProvider>
    </NextIntlClientProvider>
  );
};

const preview: Preview = {
  tags: ["autodocs"],
  decorators: [withProduct],
  beforeEach: () => {
    if (reducedMotion) stopWatching = watchMovement();
  },
  afterEach: async ({ globals }) => {
    if (!inTests) return;
    // The accessibility rules run next; half-faded text would fail them.
    await settled();
    // Without this, a theme that is not applied would pass as a second light run.
    const shown = getComputedStyle(document.documentElement).colorScheme;
    if (shown !== globals.theme) throw new Error(`Expected the ${globals.theme} theme, got ${shown}`);
    const moved = stopWatching?.() ?? [];
    if (moved.length > 0) throw new Error(`Moved with reduced motion on: ${moved.join("; ")}`);
  },
  globalTypes: {
    theme: {
      description: "Tema",
      toolbar: {
        title: "Tema",
        dynamicTitle: true,
        items: [
          { value: "light", title: "Claro", icon: "sun" },
          { value: "dark", title: "Escuro", icon: "moon" },
        ],
      },
    },
  },
  initialGlobals: { theme: preferredTheme() },
  parameters: {
    nextjs: { appDirectory: true },
    layout: "centered",
    // The theme switch paints the real canvas; the background picker would hide it.
    backgrounds: { disable: true },
    controls: { expanded: true },
    // A violation fails the test.
    a11y: { test: "error" },
    docs: { container: ThemedDocsContainer, page: ComponentPage, toc: { title: "Nesta página", headingSelector: "h2, h3" } },
  },
};

export default preview;
