import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";

import { AvatarStack, CategoryChip, HumanTable, HumanTableHead, PersonCell, RowCheckbox, Td, Th, Tr } from "@/components/ui/human-table";

import { candidates } from "./sample-data";

const meta = {
  title: "Componentes/Dados/Tabela de pessoas",
  component: HumanTable,
  subcomponents: { PersonCell, AvatarStack, CategoryChip, RowCheckbox },
  parameters: {
    docs: { description: { component: "Lista curta de pessoas, com foto e linhas de 60 px sem borda entre elas. A linha escolhida ganha um fundo arredondado. Para ordenar, filtrar e paginar, use a Tabela." } },
  },
  args: { children: null },
} satisfies Meta<typeof HumanTable>;

export default meta;
type Story = StoryObj<typeof meta>;

const team = candidates.map((person) => ({ id: person.id, name: person.name, image: null }));

function Example() {
  const [selected, setSelected] = useState<string[]>(["2"]);
  return (
    <div className="w-[min(680px,calc(100vw-104px))] rounded-[var(--radius-card)] bg-pure-snow p-3 shadow-[var(--shadow-card)]">
      <HumanTable>
        <HumanTableHead>
          <Th srOnly>Escolher</Th><Th>Pessoa</Th><Th>Área</Th><Th>Equipe</Th>
        </HumanTableHead>
        <tbody>
          {candidates.slice(0, 3).map((person, index) => {
            const checked = selected.includes(person.id);
            return (
              <Tr key={person.id} selected={checked}>
                <Td className="w-10"><RowCheckbox label={`Escolher ${person.name}`} checked={checked} onChange={(on) => setSelected(on ? [...selected, person.id] : selected.filter((id) => id !== person.id))} /></Td>
                <Td><PersonCell name={person.name} avatarUrl={null} secondary={person.role} /></Td>
                <Td><CategoryChip tone={index === 1 ? "ink" : "signal"}>{index === 1 ? "Vendas" : "Dados"}</CategoryChip></Td>
                <Td><AvatarStack people={team} max={2 + (index % 2)} /></Td>
              </Tr>
            );
          })}
        </tbody>
      </HumanTable>
    </div>
  );
}

export const Padrao: Story = { name: "Padrão", render: () => <Example /> };
