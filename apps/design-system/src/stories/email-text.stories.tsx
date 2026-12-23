import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { EmailText } from "@/components/ui/email-text";

const meta = {
  title: "Componentes/Dados/E-mail",
  component: EmailText,
  parameters: {
    docs: { description: { component: "Endereço de e-mail em coluna estreita. Quando não cabe em uma linha, continua na de baixo depois do @ ou de um ponto, sem cortar nada. O elemento em volta leva `break-words`." } },
  },
  args: { value: "ana.carolina.exemplo@empresamodelo.test" },
} satisfies Meta<typeof EmailText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = {
  name: "Padrão",
  render: (args) => (
    <p className="w-52 break-words text-small text-soft-ink">
      <EmailText {...args} />
    </p>
  ),
};
