import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Stepper } from "../components/stepper";

const meta = {
  title: "Componentes/Navegação/Passos",
  component: Stepper,
  tags: ["nova"],
  parameters: {
    docs: { description: { component: "Onde a pessoa está em uma tarefa com ordem fixa, de três a cinco passos. No celular e em coluna lateral, use na vertical. Para as etapas de um candidato, use Progresso no processo." } },
  },
  args: {
    label: "Criar vaga",
    current: 1,
    steps: [
      { id: "dados", title: "Dados", description: "Cargo e local" },
      { id: "etapas", title: "Etapas", description: "Processo seletivo" },
      { id: "divulgar", title: "Divulgação", description: "Página e portais" },
    ],
  },
  argTypes: { current: { control: { type: "range", min: 0, max: 3 } } },
} satisfies Meta<typeof Stepper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão", decorators: [(Story) => <div className="w-[min(560px,calc(100vw-104px))]"><Story /></div>] };
export const Vertical: Story = { args: { orientation: "vertical", current: 2 } };
export const Concluidos: Story = { name: "Todos concluídos", args: { orientation: "vertical", current: 3 } };
