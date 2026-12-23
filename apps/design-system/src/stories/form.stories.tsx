import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Building2 } from "lucide-react";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { FormFooter } from "@/components/ui/form-footer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const meta = {
  title: "Componentes/Campos/Formulário",
  component: FormFooter,
  parameters: {
    docs: { description: { component: "Campos em uma coluna dentro de um cartão, com o rodapé de salvar no fim. Os dois botões ficam desativados até algo mudar. Uma explicação no rodapé fica ao lado dos botões quando cabe e, quando não cabe, em uma linha acima deles." } },
  },
  args: { dirty: true, saving: false },
} satisfies Meta<typeof FormFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = {
  name: "Padrão",
  render: (args) => (
    <Card className="w-[480px]">
      <CardHeader icon={Building2} title="Dados da empresa" />
      <CardContent className="grid gap-4">
        <div className="grid gap-1.5"><Label htmlFor="nome">Nome</Label><Input id="nome" defaultValue="Empresa Exemplo" /></div>
        <div className="grid gap-1.5"><Label htmlFor="site">Site</Label><Input id="site" defaultValue="https://example.com" /></div>
      </CardContent>
      <FormFooter {...args} />
    </Card>
  ),
};

export const SemAlteracao: Story = { ...Padrao, name: "Sem alteração", args: { dirty: false } };
export const Salvando: Story = { ...Padrao, name: "Salvando", args: { saving: true } };
export const ComExplicacao: Story = {
  ...Padrao,
  name: "Com explicação",
  args: { hint: "Cada vaga pode ligar ou desligar as perguntas no próprio formulário de candidatura." },
};
