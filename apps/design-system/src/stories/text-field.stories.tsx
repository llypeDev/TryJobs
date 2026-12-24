import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const meta = {
  title: "Componentes/Campos/Texto",
  component: Input,
  subcomponents: { Textarea, Label },
  parameters: {
    docs: {
      description: {
        component: "Altura de 36 px, raio de 10, borda `mist-border` e rótulo sempre escrito acima, em 13/500, a 6 px do campo. A dica fica embaixo e dá lugar à mensagem de erro. O texto de exemplo mostra o formato e não substitui o rótulo.",
      },
    },
  },
  args: { placeholder: "nome@example.com", disabled: false },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = {
  name: "Padrão",
  render: (args) => (
    <div className="grid w-[min(320px,calc(100vw-104px))] gap-1.5">
      <Label htmlFor="email">E-mail</Label>
      <Input id="email" type="email" aria-describedby="email-dica" {...args} />
      <p id="email-dica" className="text-small text-soft-ink">Usado só para falar da vaga.</p>
    </div>
  ),
};

export const ComErro: Story = {
  name: "Com erro",
  render: () => (
    <div className="grid w-[min(320px,calc(100vw-104px))] gap-1.5">
      <Label htmlFor="email-erro">E-mail</Label>
      <Input id="email-erro" defaultValue="nome@example" aria-invalid aria-describedby="email-erro-texto" />
      <p id="email-erro-texto" className="text-small text-danger-ink">Falta o final do endereço, como .com ou .com.br.</p>
    </div>
  ),
};

export const Desativado: Story = {
  render: () => (
    <div className="grid w-[min(320px,calc(100vw-104px))] gap-1.5">
      <Label htmlFor="codigo">Código da vaga</Label>
      <Input id="codigo" defaultValue="VAGA-001" disabled />
    </div>
  ),
};

export const TextoLongo: Story = {
  name: "Texto longo",
  render: () => (
    <div className="grid w-[min(384px,calc(100vw-104px))] gap-1.5">
      <Label htmlFor="descricao">Descrição</Label>
      <Textarea id="descricao" rows={4} placeholder="Conte o que a pessoa vai fazer no dia a dia" />
    </div>
  ),
};
