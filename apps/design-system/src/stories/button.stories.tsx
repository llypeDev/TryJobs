import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Loader2, MoreHorizontal, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";

const meta = {
  title: "Componentes/Ações/Botão",
  component: Button,
  parameters: {
    docs: {
      description: {
        component:
          "Altura de 36 px (32 no pequeno, 40 no grande), 16 px de cada lado, raio de 10 e texto 14/500. Cada tela tem um botão `default`, em `near-ink`; os outros usam `outline` (borda `mist-border`), `soft` (fundo `card-inset`) ou `ghost` (sem fundo). O `destructive` usa `danger-rust`. O texto é o verbo da ação: “Criar vaga”, e não “OK”.",
      },
    },
  },
  args: { children: "Criar vaga", variant: "default", size: "default", disabled: false },
  argTypes: {
    variant: { control: "select", options: ["default", "outline", "soft", "ghost", "destructive", "link"] },
    size: { control: "select", options: ["default", "sm", "lg", "icon"] },
    asChild: { table: { disable: true } },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Principal: Story = {};

export const Variantes: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Button>Criar vaga</Button>
      <Button variant="outline">Exportar</Button>
      <Button variant="soft">Ver todas</Button>
      <Button variant="ghost">Cancelar</Button>
      <Button variant="destructive">Excluir vaga</Button>
      <Button variant="link">Saiba mais</Button>
    </div>
  ),
};

export const Tamanhos: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm">Pequeno, 32 px</Button>
      <Button>Padrão, 36 px</Button>
      <Button size="lg">Grande, 40 px</Button>
    </div>
  ),
};

export const ComIcone: Story = {
  name: "Com ícone",
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Button><Plus /> Criar vaga</Button>
      <Button variant="outline"><Trash2 /> Excluir</Button>
      <Button variant="ghost" size="icon" aria-label="Mais ações"><MoreHorizontal /></Button>
    </div>
  ),
};

export const Estados: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Button>Normal</Button>
      <Button disabled>Desativado</Button>
      <Button disabled><Loader2 className="animate-spin" /> Salvando</Button>
    </div>
  ),
};
