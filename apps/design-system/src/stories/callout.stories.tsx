import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Callout } from "@/components/ui/callout";

const meta = {
  title: "Componentes/Avisos/Bloco de aviso",
  component: Callout,
  parameters: {
    docs: { description: { component: "Mensagem que fica na tela, perto do assunto dela. Diz o que aconteceu e o que fazer. Os tons de atenção e erro são anunciados na hora pelo leitor de tela." } },
  },
  args: { tone: "info", title: "Vaga sem responsável", children: "Escolha uma pessoa para receber os avisos." },
  argTypes: { icon: { table: { disable: true } } },
} satisfies Meta<typeof Callout>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão", render: (args) => <Callout {...args} className="w-[min(480px,calc(100vw-104px))]" /> };

export const Tons: Story = {
  render: () => (
    <div className="grid w-[min(480px,calc(100vw-104px))] gap-3">
      <Callout tone="info" title="Vaga sem responsável">Escolha uma pessoa para receber os avisos.</Callout>
      <Callout tone="success" title="E-mail conectado">As mensagens já saem do seu endereço.</Callout>
      <Callout tone="warning" title="A vaga vence hoje">Mude a data de término para continuar recebendo candidaturas.</Callout>
      <Callout tone="danger" title="O envio falhou">Confira o servidor de e-mail nas configurações e envie de novo.</Callout>
    </div>
  ),
};
