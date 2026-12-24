import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Bell, Globe } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SettingRow, SettingRows } from "@/components/ui/setting-row";
import { Switch } from "@/components/ui/switch";

const meta = {
  title: "Componentes/Dados/Linha de configuração",
  component: SettingRow,
  subcomponents: { SettingRows },
  parameters: { docs: { description: { component: "Nome e explicação à esquerda, controle à direita. No celular, o controle vai para baixo. Uma linha fina separa as opções." } } },
  args: { title: "Avisos por e-mail" },
} satisfies Meta<typeof SettingRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = {
  name: "Padrão",
  render: () => (
    <Card className="w-[min(600px,calc(100vw-104px))] gap-0 py-0">
      <SettingRows>
        <SettingRow
          icon={<Bell />}
          title="Avisos por e-mail"
          description="Receba um e-mail quando alguém se candidatar."
          htmlFor="linha-avisos"
          descriptionId="linha-avisos-dica"
          control={<Switch id="linha-avisos" aria-describedby="linha-avisos-dica" defaultChecked />}
        />
        <SettingRow
          icon={<Globe />}
          title="Página de vagas"
          description="Endereço público com as vagas abertas."
          control={<Button variant="outline" size="sm">Configurar</Button>}
        />
      </SettingRows>
    </Card>
  ),
};
