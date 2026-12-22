import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const meta = {
  title: "Componentes/Campos/Marcação e chave",
  component: Switch,
  subcomponents: { Checkbox },
  parameters: {
    docs: {
      description: {
        component: "A chave (36 × 20 px, verde `success-olive` quando ligada) liga ou desliga algo na hora, sem botão de salvar. A caixa de marcação (16 px, raio de 5) seleciona itens ou confirma uma condição que só vale ao enviar o formulário.",
      },
    },
  },
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Chave: Story = {
  render: () => (
    <div className="grid gap-4">
      <div className="flex items-center gap-3"><Switch id="avisos" defaultChecked /><Label htmlFor="avisos">Receber avisos por e-mail</Label></div>
      <div className="flex items-center gap-3"><Switch id="resumo" /><Label htmlFor="resumo">Resumo semanal</Label></div>
      <div className="flex items-center gap-3"><Switch id="fixo" disabled /><Label htmlFor="fixo">Desativada</Label></div>
    </div>
  ),
};

export const Marcacao: Story = {
  name: "Marcação",
  render: () => (
    <div className="grid gap-4">
      <div className="flex items-center gap-2.5"><Checkbox id="remoto" defaultChecked /><Label htmlFor="remoto">Aceita trabalho remoto</Label></div>
      <div className="flex items-center gap-2.5"><Checkbox id="viagem" /><Label htmlFor="viagem">Exige viagem</Label></div>
      <div className="flex items-center gap-2.5"><Checkbox id="parcial" checked="indeterminate" /><Label htmlFor="parcial">Parte dos itens selecionada</Label></div>
    </div>
  ),
};
