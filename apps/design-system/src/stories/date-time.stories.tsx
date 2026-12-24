import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { TimeSelect } from "@/components/ui/time-select";

const meta = {
  title: "Componentes/Campos/Data e hora",
  component: DatePicker,
  subcomponents: { TimeSelect },
  parameters: {
    docs: { description: { component: "A data aparece no formato do idioma e é guardada como `AAAA-MM-DD`. Use `min` e `max` para impedir datas que não valem, em vez de avisar depois." } },
  },
} satisfies Meta<typeof DatePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Data: Story = {
  render: () => (
    <div className="grid w-64 gap-1.5">
      <Label htmlFor="data">Início da vaga</Label>
      <DatePicker id="data" defaultValue="2030-03-14" />
    </div>
  ),
};

export const DataEHora: Story = {
  name: "Data e hora",
  render: () => (
    <div className="flex flex-wrap gap-3">
      <div className="grid w-56 gap-1.5">
        <Label htmlFor="dia">Dia da entrevista</Label>
        <DatePicker id="dia" />
      </div>
      <div className="grid w-36 gap-1.5">
        <Label htmlFor="hora">Horário</Label>
        <TimeSelect id="hora" defaultValue="14:30" />
      </div>
    </div>
  ),
};
