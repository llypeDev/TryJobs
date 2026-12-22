import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { AiButton } from "@/components/ui/AiButton";

const meta = {
  title: "Componentes/Ações/Botão de IA",
  component: AiButton,
  parameters: {
    docs: { description: { component: "Marca as ações feitas pela IA. Use só quando a IA gera ou analisa algo, para que o sinal continue tendo sentido." } },
  },
  args: { children: "Resumir currículo", loading: false },
} satisfies Meta<typeof AiButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão" };
export const Trabalhando: Story = { args: { loading: true, loadingText: "Resumindo" } };
export const Contorno: Story = { args: { variant: "outline" } };
