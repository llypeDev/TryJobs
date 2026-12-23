import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { StageDot } from "@/components/ui/stage-dot";
import { STAGE_SWATCHES } from "@/lib/stage-colors";

const meta = {
  title: "Componentes/Dados/Cor da etapa",
  component: StageDot,
  parameters: {
    docs: { description: { component: "Ponto de 8 px com a cor que a pessoa escolheu para a etapa. Fica sempre ao lado do nome, porque a cor sozinha não diz qual é a etapa. A cor guardada é um tom claro, e o ponto usa a versão forte dela, que muda no tema escuro." } },
  },
  args: { color: STAGE_SWATCHES[0].value },
  argTypes: { color: { control: "select", options: STAGE_SWATCHES.map((swatch) => swatch.value) } },
} satisfies Meta<typeof StageDot>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = {
  name: "Padrão",
  render: (args) => (
    <span className="flex items-center gap-2 text-body text-near-ink">
      <StageDot {...args} />
      Candidatura
    </span>
  ),
};

const names = ["Candidatura", "Triagem", "Entrevista", "Proposta", "Contratado", "Reprovado", "Teste prático", "Banco de talentos"];

export const Funil: Story = {
  render: () => (
    <ul className="space-y-2">
      {STAGE_SWATCHES.map((swatch, index) => (
        <li key={swatch.id} className="flex items-center gap-2 text-body text-near-ink">
          <StageDot color={swatch.value} />
          {names[index]}
        </li>
      ))}
    </ul>
  ),
};
