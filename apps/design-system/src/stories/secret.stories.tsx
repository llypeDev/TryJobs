import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Label } from "@/components/ui/label";
import { SecretField } from "@/components/ui/secret-field";
import { SecretInput } from "@/components/ui/secret-input";

const meta = {
  title: "Componentes/Campos/Chave e segredo",
  component: SecretField,
  subcomponents: { SecretInput },
  parameters: {
    docs: { description: { component: "Mostra uma chave já criada, escondida até a pessoa pedir, com botão de copiar. Para digitar uma chave, use `SecretInput`: ele esconde o texto e não deixa o navegador preencher com a senha de login." } },
  },
  args: { label: "Chave de API", value: "chave-de-exemplo-0000" },
} satisfies Meta<typeof SecretField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão", decorators: [(Story) => <div className="w-[min(440px,calc(100vw-104px))]"><Story /></div>] };
export const Digitar: Story = {
  name: "Para digitar",
  render: () => (
    <div className="grid w-[min(360px,calc(100vw-104px))] gap-1.5">
      <Label htmlFor="chave">Chave do serviço de e-mail</Label>
      <SecretInput id="chave" defaultValue="exemplo" />
    </div>
  ),
};
