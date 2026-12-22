import path from "node:path";
import { fileURLToPath } from "node:url";

import type { StorybookConfig } from "@storybook/nextjs-vite";
import remarkGfm from "remark-gfm";

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, "../../web");

/**
 * The site documents the components the product ships: stories import them from
 * `apps/web/src/components/ui`, so there is no second copy to keep in step.
 */
const config: StorybookConfig = {
  framework: { name: "@storybook/nextjs-vite", options: {} },
  stories: ["../src/pages/**/*.mdx", "../src/stories/**/*.stories.tsx"],
  addons: [
    // MDX has no tables without this plugin.
    { name: "@storybook/addon-docs", options: { mdxPluginOptions: { mdxCompileOptions: { remarkPlugins: [remarkGfm] } } } },
    "@storybook/addon-a11y",
  ],
  staticDirs: [
    { from: "../public", to: "/" },
    { from: "../generated/tokens", to: "/tokens" },
    { from: "../../web/src/app/fonts/instrument-sans", to: "/fonts" },
  ],
  storySorts: [
    {
      order: [
        "Comece aqui",
        ["Visão geral", "Usar em outro sistema", "Princípios", "Conferência"],
        "Fundamentos",
        ["Cores", "Tipografia", "Espaço e forma", "Ícones", "Movimento", "Acessibilidade"],
        "Padrões",
        ["Estrutura de tela", "Estados"],
        "Componentes",
        ["Ações", ["Botão"], "Campos", ["Texto"], "Dados", ["Cartão", "Tabela"], "Janelas e menus", ["Janela"], "Avisos", "Navegação"],
      ],
    },
  ],
  // Also the last part of every page address, so no accents.
  docs: { defaultName: "Guia" },
  // TryJobs collects no usage data, and neither do the tools it ships.
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  viteFinal(viteConfig) {
    viteConfig.resolve = {
      ...viteConfig.resolve,
      alias: { ...(viteConfig.resolve?.alias as Record<string, string>), "@": path.join(web, "src") },
      // The components resolve React from apps/web and the stories from here.
      dedupe: ["react", "react-dom", "next-intl", "sonner"],
    };
    return viteConfig;
  },
};

export default config;
