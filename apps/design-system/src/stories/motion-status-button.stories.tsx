import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useState } from "react";
import { expect } from "storybook/test";

import { StatusButton, type ButtonStatus } from "../motion/status-button";

const labels = { idle: "Salvar", pending: "Salvando…", done: "Salvo", error: "Tentar de novo" };

const meta = {
  title: "Movimento/Botão com andamento",
  component: StatusButton,
  tags: ["motion", "nova"],
  parameters: {
    docs: { description: { component: "O próprio botão conta o que está acontecendo: salvando, salvo ou com erro. A largura não muda, o foco continua nele e o leitor de tela ouve cada situação." } },
  },
  args: { status: "idle", labels },
} satisfies Meta<typeof StatusButton>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example({ fails = false }: { fails?: boolean }) {
  const [status, setStatus] = useState<ButtonStatus>("idle");
  useEffect(() => {
    if (status === "idle" || status === "error") return;
    const timer = setTimeout(() => setStatus(status === "done" ? "idle" : fails ? "error" : "done"), status === "done" ? 1600 : 900);
    return () => clearTimeout(timer);
  }, [status, fails]);
  return <StatusButton status={status} labels={labels} onClick={() => setStatus("pending")} />;
}

export const Padrao: Story = {
  name: "Padrão",
  render: () => <Example />,
  play: async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Salvar" });
    // The font may still be on its way, and it changes every width.
    await document.fonts.ready;
    const width = button.offsetWidth;
    await userEvent.click(button);
    await expect(await canvas.findByRole("button", { name: "Salvo" }, { timeout: 2000 })).toHaveFocus();
    await expect(button.offsetWidth).toBe(width);
  },
};
export const ComErro: Story = { name: "Com erro", render: () => <Example fails /> };
export const Situacoes: Story = {
  name: "Todas as situações",
  render: () => (
    <div className="flex flex-wrap gap-3">
      {(["idle", "pending", "done", "error"] as const).map((status) => <StatusButton key={status} status={status} labels={labels} variant={status === "error" ? "outline" : "default"} />)}
    </div>
  ),
};
