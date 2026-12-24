import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { RouteError } from "@/components/ui/route-error";

const meta = {
  title: "Componentes/Avisos/Erro na tela",
  component: RouteError,
  parameters: {
    docs: { description: { component: "Quando uma parte da tela falha: o que houve, tentar de novo, um caminho de volta e um código curto para o suporte. O menu e o resto do sistema continuam funcionando." } },
  },
  args: { error: Object.assign(new Error("Exemplo de falha"), { digest: "0000000000" }), reset: () => undefined },
} satisfies Meta<typeof RouteError>;

export default meta;

export const Padrao: StoryObj<typeof meta> = { name: "Padrão" };
