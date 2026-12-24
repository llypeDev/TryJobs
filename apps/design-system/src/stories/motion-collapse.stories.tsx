import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useId, useState } from "react";
import { expect, waitFor } from "storybook/test";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

import { Collapse } from "../motion/collapse";

const meta = {
  title: "Movimento/Abrir no lugar",
  component: Collapse,
  tags: ["motion", "nova"],
  parameters: {
    docs: { description: { component: "Conteúdo que abre e empurra o que vem embaixo. É o único caso em que a altura anima. O que foi digitado continua lá ao fechar, e o foco não entra no que está fechado." } },
  },
  args: { id: "", open: false, children: null },
} satisfies Meta<typeof Collapse>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example() {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="w-[min(360px,calc(100vw-104px))] rounded-[var(--radius-card)] bg-pure-snow p-5 shadow-[var(--shadow-card)]">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={`${id}-switch`}>Informar faixa salarial</Label>
        <Switch id={`${id}-switch`} checked={open} onCheckedChange={setOpen} aria-expanded={open} aria-controls={id} />
      </div>
      <Collapse id={id} open={open}>
        <div className="grid gap-1.5 px-1 pt-4 pb-1">
          <Label htmlFor={`${id}-pay`}>Salário mensal</Label>
          <Input id={`${id}-pay`} placeholder="R$ 0,00" />
        </div>
      </Collapse>
      <p className="mt-4 border-t border-hairline pt-4 text-small text-soft-ink">O restante do formulário acompanha.</p>
    </div>
  );
}

export const Padrao: Story = {
  name: "Padrão",
  render: () => <Example />,
  play: async ({ canvas, userEvent }) => {
    const pay = canvas.getByPlaceholderText("R$ 0,00");
    await expect(pay.closest("[inert]")).not.toBeNull();
    await userEvent.click(canvas.getByRole("switch"));
    await waitFor(() => expect(pay).toBeVisible());
    await expect(pay.closest("[inert]")).toBeNull();
  },
};
