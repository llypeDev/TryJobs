import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { ProgressBar, ProgressRing } from "../components/progress";

const meta = {
  title: "Componentes/Dados/Progresso",
  component: ProgressBar,
  subcomponents: { ProgressRing },
  tags: ["nova"],
  parameters: {
    docs: { description: { component: "Quanto já foi feito de algo que tem fim. O número fica sempre escrito ao lado. Sem total conhecido, deixe o valor de fora e a barra só mostra que há trabalho em andamento." } },
  },
  args: { label: "Currículos lidos", value: 62 },
  argTypes: { value: { control: { type: "range", min: 0, max: 100 } } },
  decorators: [(Story) => <div className="w-[min(360px,calc(100vw-104px))]"><Story /></div>],
} satisfies Meta<typeof ProgressBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão" };
export const ComContagem: Story = { name: "Com contagem", args: { label: "Perfil preenchido", value: 60, detail: "3 de 5 seções" } };
export const SemTotal: Story = { name: "Sem total conhecido", args: { label: "Importando candidatos", value: undefined } };
export const Anel: Story = {
  render: () => (
    <div className="flex items-center gap-6">
      <ProgressRing label="Configuração da vaga" value={25} />
      <ProgressRing label="Avaliações entregues" value={70} />
      <ProgressRing label="Documentos recebidos" value={100} size={72} />
    </div>
  ),
};
