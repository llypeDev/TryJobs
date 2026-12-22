import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Badge } from "@/components/ui/badge";
import { StatusPill } from "@/components/ui/status-pill";

const meta = {
  title: "Componentes/Dados/Etiqueta de situação",
  component: StatusPill,
  subcomponents: { Badge },
  parameters: {
    docs: {
      description: {
        component:
          "Pílula com ponto de 6 px e texto 12/500. A palavra diz a situação e a cor reforça. `neutral` para o que não começou, `info` em andamento, `success` concluído, `warning` pede atenção, `danger` falhou ou foi recusado. O verde-limão (`signal`, em `Badge`) fica só para pendência nova.",
      },
    },
  },
  args: { tone: "success", size: "md", dot: true, children: "Aberta" },
  argTypes: { icon: { table: { disable: true } } },
} satisfies Meta<typeof StatusPill>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão" };

export const Tons: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <StatusPill tone="neutral">Rascunho</StatusPill>
      <StatusPill tone="info">Em análise</StatusPill>
      <StatusPill tone="success">Aberta</StatusPill>
      <StatusPill tone="warning">Vence hoje</StatusPill>
      <StatusPill tone="danger">Recusada</StatusPill>
      <StatusPill tone="accent">Sua vaga</StatusPill>
    </div>
  ),
};

export const Etiquetas: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Badge variant="tag">Tecnologia</Badge>
      <Badge variant="outline">Remoto</Badge>
      <Badge variant="secondary">Júnior</Badge>
      <Badge variant="signal">3 novas</Badge>
    </div>
  ),
};
