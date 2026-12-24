import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect } from "storybook/test";

import { Pagination } from "../components/pagination";

const meta = {
  title: "Componentes/Navegação/Paginação",
  component: Pagination,
  tags: ["nova"],
  parameters: {
    docs: { description: { component: "Páginas de uma lista longa. A quantidade de botões não muda ao avançar, então o próximo clique cai no mesmo lugar. No celular ficam só as setas e a posição. A Tabela já traz a própria paginação." } },
  },
  args: { page: 6, pageCount: 24, onPageChange: () => undefined },
} satisfies Meta<typeof Pagination>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example({ page: first, pageCount }: { page: number; pageCount: number }) {
  const [page, setPage] = useState(first);
  return <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />;
}

export const Padrao: Story = {
  name: "Padrão",
  render: (args) => <Example {...args} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Próxima página" }));
    await expect(canvas.getByText("Página 7 de 24")).toBeInTheDocument();
  },
};
export const Poucas: Story = { name: "Poucas páginas", args: { page: 1, pageCount: 4 }, render: (args) => <Example {...args} /> };
