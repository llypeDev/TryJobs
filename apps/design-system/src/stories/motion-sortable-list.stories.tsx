import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect } from "storybook/test";

import { SortableList } from "../motion/sortable-list";

const meta = {
  title: "Movimento/Lista que se ordena",
  component: SortableList,
  tags: ["motion", "nova"],
  parameters: {
    docs: { description: { component: "Arraste pela alça ou use as setas de cada linha. As setas não são opcionais: é por elas que quem usa teclado, leitor de tela ou não consegue arrastar faz o mesmo." } },
  },
} satisfies Meta<typeof SortableList>;

export default meta;

function Example() {
  const [stages, setStages] = useState([
    { id: "triagem", name: "Triagem" },
    { id: "entrevista", name: "Entrevista" },
    { id: "teste", name: "Teste prático" },
    { id: "proposta", name: "Proposta" },
  ]);
  return <SortableList label="Etapas do processo" items={stages} onItemsChange={setStages} className="w-[min(380px,calc(100vw-104px))]" />;
}

export const Padrao: StoryObj = {
  name: "Padrão",
  render: () => <Example />,
  play: async ({ canvas, userEvent }) => {
    const up = canvas.getByRole("button", { name: "Subir Entrevista" });
    await userEvent.click(up);
    await expect(canvas.getAllByRole("listitem")[0]).toHaveTextContent("Entrevista");
    await expect(up).toHaveFocus();
    await expect(canvas.getByText("Entrevista, posição 1 de 4")).toBeInTheDocument();
  },
};
