import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { TextShimmer } from "@/components/ui/text-shimmer";

const meta = {
  title: "Componentes/Avisos/Texto de espera",
  component: TextShimmer,
  parameters: {
    docs: { description: { component: "Uma luz passa pelo texto enquanto a IA trabalha. Só em frase de andamento, uma linha por vez, e nunca em algo já pronto. Com movimento reduzido, fica o texto parado." } },
  },
  args: { children: "Lendo 3 currículos…" },
} satisfies Meta<typeof TextShimmer>;

export default meta;

export const Padrao: StoryObj<typeof meta> = { name: "Padrão" };
