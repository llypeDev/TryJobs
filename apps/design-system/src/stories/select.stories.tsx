import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const meta = {
  title: "Componentes/Campos/Seleção",
  component: Select,
  subcomponents: { SelectTrigger, SelectContent, SelectItem },
  parameters: {
    docs: { description: { component: "Escolha única em uma lista de cinco ou mais opções. Com até quatro opções curtas, prefira Controle segmentado." } },
  },
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = {
  name: "Padrão",
  render: () => (
    <div className="grid w-[min(288px,calc(100vw-104px))] gap-1.5">
      <Label htmlFor="contrato">Tipo de contrato</Label>
      <Select defaultValue="clt">
        <SelectTrigger id="contrato" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="clt">CLT</SelectItem>
          <SelectItem value="estagio">Estágio</SelectItem>
          <SelectItem value="aprendiz">Aprendiz</SelectItem>
          <SelectItem value="temporario">Temporário</SelectItem>
          <SelectItem value="pj">Pessoa jurídica</SelectItem>
        </SelectContent>
      </Select>
    </div>
  ),
};

export const SemEscolha: Story = {
  name: "Sem escolha",
  render: () => (
    <div className="grid w-[min(288px,calc(100vw-104px))] gap-1.5">
      <Label htmlFor="unidade">Unidade</Label>
      <Select>
        <SelectTrigger id="unidade" className="w-full"><SelectValue placeholder="Escolha a unidade" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="a">Unidade A</SelectItem>
          <SelectItem value="b">Unidade B</SelectItem>
        </SelectContent>
      </Select>
    </div>
  ),
};
