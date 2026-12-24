import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Card, CardContent } from "@/components/ui/card";
import { StatTile } from "@/components/ui/stat-tile";

const meta = {
  title: "Componentes/Dados/Indicador",
  component: StatTile,
  parameters: {
    docs: { description: { component: "Bloco `card-inset` com raio de 12, rótulo curto e número em 28 px. Zero aparece mais claro (`muted`), para os números vivos se destacarem. O indicador que filtra a lista abaixo fica com contorno preto (`selected`)." } },
  },
  args: { label: "Candidaturas", value: "128", hint: "Últimos 30 dias", selected: false, muted: false },
} satisfies Meta<typeof StatTile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão", render: (args) => <div className="w-52"><StatTile {...args} /></div> };

export const Conjunto: Story = {
  render: () => (
    <Card className="w-[min(640px,calc(100vw-104px))]">
      <CardContent className="grid grid-cols-3 gap-2">
        <StatTile label="Vagas abertas" value="12" selected />
        <StatTile label="Entrevistas na semana" value="7" />
        <StatTile label="Propostas pendentes" value="0" muted />
      </CardContent>
    </Card>
  ),
};
