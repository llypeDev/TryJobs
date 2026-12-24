import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { expect } from "storybook/test";

import { Button } from "@/components/ui/button";

import { IconSwap } from "../motion/icon-swap";

const meta = {
  title: "Movimento/Troca de ícone",
  component: IconSwap,
  tags: ["motion", "nova"],
  parameters: {
    docs: { description: { component: "Um ícone dá lugar a outro no mesmo ponto, em 150 ms: copiar vira certo. Só o desenho muda; o texto do botão, ou o nome dele para o leitor de tela, precisa mudar junto." } },
  },
  args: { id: "", children: null },
} satisfies Meta<typeof IconSwap>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Button variant="outline" onClick={() => setCopied(true)}>
      <IconSwap id={copied ? "copied" : "copy"}>{copied ? <Check /> : <Copy />}</IconSwap>
      <span aria-live="polite">{copied ? "Link copiado" : "Copiar link"}</span>
    </Button>
  );
}

export const Padrao: Story = {
  name: "Padrão",
  render: () => <Example />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Copiar link" }));
    await expect(await canvas.findByRole("button", { name: "Link copiado" })).toBeVisible();
  },
};
