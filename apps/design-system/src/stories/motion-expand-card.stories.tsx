import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, screen, waitFor } from "storybook/test";

import { ExpandCard } from "../motion/expand-card";

const meta = {
  title: "Movimento/Cartão que vira janela",
  component: ExpandCard,
  tags: ["motion", "nova"],
  parameters: {
    docs: { description: { component: "O cartão cresce até virar a janela e volta para o lugar ao fechar. Use quando a janela mostra o resto daquele cartão. Nos outros casos, a Janela comum basta." } },
  },
  args: {
    title: "Analista de dados",
    summary: "12 candidatos, 3 em entrevista",
    children: "Vaga aberta há oito dias, com duas entrevistas marcadas para esta semana. A próxima etapa é o teste prático.",
  },
  decorators: [(Story) => <div className="w-[min(320px,calc(100vw-104px))]"><Story /></div>],
} satisfies Meta<typeof ExpandCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = {
  name: "Padrão",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Analista de dados/ }));
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Analista de dados" })).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(canvas.getByRole("button", { name: /Analista de dados/ })).toHaveFocus());
  },
};
