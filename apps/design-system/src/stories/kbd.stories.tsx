import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Kbd } from "../components/kbd";

const meta = {
  title: "Componentes/Dados/Tecla de atalho",
  component: Kbd,
  tags: ["nova"],
  parameters: {
    docs: { description: { component: "As teclas de um atalho, escritas como no teclado. Fica no fim da linha do menu ou na dica do botão. O atalho nunca é o único jeito de fazer a ação." } },
  },
  args: { keys: ["Ctrl", "K"] },
} satisfies Meta<typeof Kbd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão" };
export const NaLinha: Story = {
  name: "Em uma lista",
  render: () => (
    <ul className="grid w-[min(288px,calc(100vw-104px))] gap-3 text-body text-near-ink">
      <li className="flex items-center justify-between">Buscar <Kbd keys={["Ctrl", "K"]} /></li>
      <li className="flex items-center justify-between">Próximo candidato <Kbd keys={["J"]} /></li>
      <li className="flex items-center justify-between">Enviar comentário <Kbd keys={["Ctrl", "Enter"]} /></li>
    </ul>
  ),
};
