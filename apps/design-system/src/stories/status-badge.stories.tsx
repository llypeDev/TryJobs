import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { ApplicationStatusBadge, JobStatusBadge } from "@/components/ui/StatusBadge";

const meta = {
  title: "Componentes/Dados/Situação da vaga e da candidatura",
  component: JobStatusBadge,
  subcomponents: { ApplicationStatusBadge },
  parameters: {
    docs: { description: { component: "A etiqueta que lê a situação guardada no banco e escolhe texto e cor. Só existe no TryJobs. Em outro sistema, monte a sua com a Etiqueta de situação." } },
  },
  args: { status: "open" },
  argTypes: { status: { control: "select", options: ["draft", "open", "closed"] } },
} satisfies Meta<typeof JobStatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão" };
export const Todas: Story = {
  name: "Todas as situações",
  render: () => (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">{["draft", "open", "closed"].map((status) => <JobStatusBadge key={status} status={status} />)}</div>
      <div className="flex flex-wrap gap-2">{["active", "hired", "rejected", "withdrawn"].map((status) => <ApplicationStatusBadge key={status} status={status} />)}</div>
    </div>
  ),
};
