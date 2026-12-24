import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { PipelineSpine } from "@/components/ui/PipelineSpine";

const meta = {
  title: "Componentes/Dados/Progresso no processo",
  component: PipelineSpine,
  parameters: { docs: { description: { component: "Mostra em que etapa a pessoa está. As etapas vencidas ficam preenchidas, a contratação é verde e a reprovação é vermelha. O nome da etapa fica sempre escrito." } } },
  args: { current: "Entrevista", currentKind: "interview", showLabel: true, className: "w-[min(288px,calc(100vw-104px))]" },
} satisfies Meta<typeof PipelineSpine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EmAndamento: Story = { name: "Em andamento" };
export const Contratacao: Story = { name: "Contratação", args: { current: "Contratado", currentKind: "hired" } };
export const Reprovacao: Story = { name: "Reprovação", args: { current: "Reprovado", currentKind: "rejected" } };
