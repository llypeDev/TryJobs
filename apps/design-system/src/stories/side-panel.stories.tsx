import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { InfoRow, InfoRows } from "@/components/ui/info-row";
import { SidePanel } from "@/components/ui/side-panel";

function Example() {
  const [open, setOpen] = useState(true);
  return (
    <SidePanel
      open={open}
      onOpenChange={setOpen}
      trigger={<Button variant="outline">Ver candidatura</Button>}
      title="Ana Exemplo"
      description="Analista de dados"
      footer={
        <>
          <Button variant="outline" onClick={() => setOpen(false)}>Fechar</Button>
          <Button onClick={() => setOpen(false)}>Avançar etapa</Button>
        </>
      }
    >
      <InfoRows>
        <InfoRow label="Etapa" value="Entrevista" />
        <InfoRow label="E-mail" value="ana@example.com" />
        <InfoRow label="Pretensão" />
      </InfoRows>
    </SidePanel>
  );
}

const meta = {
  title: "Componentes/Janelas e menus/Painel lateral",
  component: SidePanel,
  parameters: {
    docs: {
      story: { inline: false, height: "480px" },
      description: { component: "Para ver ou editar um item sem perder a lista de vista. Entra pela direita, com até 448 px, e vira uma folha que sobe do rodapé abaixo de 768 px." },
    },
  },
  args: { open: true, onOpenChange: () => undefined, title: "", children: null },
  render: () => <Example />,
} satisfies Meta<typeof SidePanel>;

export default meta;

export const Padrao: StoryObj<typeof meta> = { name: "Padrão" };
