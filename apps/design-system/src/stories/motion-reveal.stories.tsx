import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor } from "storybook/test";

import { Card, CardContent } from "@/components/ui/card";

import { Reveal, Stagger, StaggerItem } from "../motion/reveal";
import { Replay } from "./replay";
import { candidates } from "./sample-data";

const meta = {
  title: "Movimento/Entrada",
  component: Reveal,
  subcomponents: { Stagger, StaggerItem },
  tags: ["motion", "nova"],
  parameters: {
    docs: { description: { component: "O que acabou de chegar aparece subindo 6 px em 220 ms. Vários itens entram com 40 ms entre um e outro. Não use no que já estava na tela quando a página abriu." } },
  },
  args: { children: null },
} satisfies Meta<typeof Reveal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Sequencia: Story = {
  name: "Em sequência",
  render: () => (
    <Replay>
      <Stagger className="grid gap-2">
        {candidates.map((person) => (
          <StaggerItem key={person.id}>
            <Card><CardContent className="py-3 text-body">{person.name}</CardContent></Card>
          </StaggerItem>
        ))}
      </Stagger>
    </Replay>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Repetir" }));
    await waitFor(() => expect(canvas.getByText(candidates[3].name)).toBeVisible());
  },
};

export const UmBloco: Story = {
  name: "Um bloco",
  render: () => (
    <Replay>
      <Reveal>
        <Card><CardContent className="py-4 text-body">Resumo pronto: 12 pessoas têm a experiência pedida.</CardContent></Card>
      </Reveal>
    </Replay>
  ),
};
