import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";

import { FILTER_ALL, FilterPill } from "@/components/ui/FilterPill";

const meta = {
  title: "Componentes/Campos/Filtro em pílula",
  component: FilterPill,
  parameters: {
    docs: { description: { component: "Filtro de uma lista, em linha, com o nome em cinza e o valor em destaque. O fundo fica verde claro quando há filtro aplicado. O item Todos entra sozinho na lista." } },
  },
  args: { label: "Situação", value: FILTER_ALL, onChange: () => undefined, options: ["open", "closed"] },
} satisfies Meta<typeof FilterPill>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example() {
  const [status, setStatus] = useState("open");
  const [city, setCity] = useState(FILTER_ALL);
  return (
    <div className="flex flex-wrap gap-2">
      <FilterPill label="Situação" value={status} onChange={setStatus} options={["open", "closed", "draft"]} labelMap={{ open: "Aberta", closed: "Encerrada", draft: "Rascunho" }} />
      <FilterPill label="Cidade" value={city} onChange={setCity} options={["Cidade Modelo", "Cidade Teste"]} />
    </div>
  );
}

export const Padrao: Story = { name: "Padrão", render: () => <Example /> };
