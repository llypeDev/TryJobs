import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Briefcase } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { InfoRow, InfoRows } from "@/components/ui/info-row";

const meta = {
  title: "Componentes/Dados/Cartão",
  component: CardHeader,
  subcomponents: { Card, CardContent, IconTile, InfoRow },
  parameters: {
    docs: {
      description: {
        component: "Fundo branco, raio de 16 px, 20 px de espaço interno e contorno de 1 px, sem sombra projetada. O título vem com um ícone no quadro. Dentro do cartão, os dados ficam em linhas cinza (`InfoRow`), nunca em outro cartão.",
      },
    },
  },
} satisfies Meta<typeof CardHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ComDados: Story = {
  name: "Com dados",
  render: () => (
    <Card className="w-[min(440px,calc(100vw-104px))]">
      <CardHeader icon={Briefcase} title="Vaga" count={3} action={<Button variant="soft" size="sm">Editar</Button>} />
      <CardContent>
        <InfoRows>
          <InfoRow label="Cargo" value="Analista de dados" />
          <InfoRow label="Contrato" value="CLT" />
          <InfoRow label="Faixa salarial" />
        </InfoRows>
      </CardContent>
    </Card>
  ),
};

export const QuadrosDeIcone: Story = {
  name: "Quadros de ícone",
  render: () => (
    <div className="flex items-center gap-3">
      <IconTile icon={Briefcase} size="sm" />
      <IconTile icon={Briefcase} />
      <IconTile icon={Briefcase} size="lg" />
      <IconTile icon={Briefcase} size="xl" />
      <IconTile icon={Briefcase} size="xl" tone="sage" />
    </div>
  ),
};
