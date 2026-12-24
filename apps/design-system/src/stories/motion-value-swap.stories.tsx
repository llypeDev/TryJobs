import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect } from "storybook/test";

import { Button } from "@/components/ui/button";
import { ValueSwap } from "@/components/ui/value-swap";

const meta = {
  title: "Movimento/Número que muda",
  component: ValueSwap,
  tags: ["motion"],
  parameters: {
    docs: { description: { component: "Os algarismos giram até o novo valor em 350 ms. O TryJobs usa nos indicadores. Serve para o total que muda por causa de um filtro ou de uma ação, não para contar de zero quando a página abre." } },
  },
  args: { value: 128 },
} satisfies Meta<typeof ValueSwap>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example() {
  const [total, setTotal] = useState(1284);
  return (
    <div className="flex items-end gap-6">
      <div>
        <p className="text-small text-soft-ink">Candidaturas</p>
        <p className="text-hero font-semibold text-near-ink tabular-nums"><ValueSwap value={total} /></p>
      </div>
      <Button variant="outline" size="sm" onClick={() => setTotal(total === 1284 ? 367 : 1284)}>{total === 1284 ? "Só este mês" : "Todo o período"}</Button>
    </div>
  );
}

export const Padrao: Story = {
  name: "Padrão",
  render: () => <Example />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Só este mês" }));
    await expect(await canvas.findByRole("button", { name: "Todo o período" })).toBeVisible();
  },
};
