import type { Decorator, Preview } from "@storybook/nextjs-vite";
import { NextIntlClientProvider } from "next-intl";

import { ThemeProvider } from "@/components/ThemeProvider";
import { TooltipProvider } from "@/components/ui/tooltip";

import { labels, ui } from "../../web/messages/pt-BR.json";
import { ComponentPage, ThemedDocsContainer } from "./docs";
import "./preview.css";
import { useSiteTheme } from "./site-theme";

const withProduct: Decorator = (Story) => {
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
  initialGlobals: { theme: "light" },
  parameters: {
    nextjs: { appDirectory: true },
    layout: "centered",
    // The theme switch paints the real canvas; the background picker would hide it.
    backgrounds: { disable: true },
    controls: { expanded: true },
    docs: { container: ThemedDocsContainer, page: ComponentPage, toc: { title: "Nesta página", headingSelector: "h2, h3" } },
  },
};

export default preview;
