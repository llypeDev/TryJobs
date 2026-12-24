import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, waitFor } from "storybook/test";

import { PillTabs } from "../motion/pill-tabs";

const meta = {
  title: "Movimento/Abas com fundo deslizante",
  component: PillTabs,
  tags: ["motion", "nova"],
  parameters: {
    docs: { description: { component: "O fundo desliza até a aba escolhida, como no menu do topo do TryJobs. A mola `spring-pill` assenta em cerca de 200 ms. As setas do teclado trocam de aba." } },
  },
} satisfies Meta<typeof PillTabs>;

export default meta;

type Tab = "resumo" | "curriculo" | "avaliacoes";

function Example() {
  const [tab, setTab] = useState<Tab>("resumo");
  return (
    <PillTabs<Tab>
      label="Perfil"
      value={tab}
      onValueChange={setTab}
      className="w-[min(420px,calc(100vw-104px))]"
      tabs={[
        { value: "resumo", label: "Resumo", content: <p className="text-body text-soft-ink">Três anos em vendas internas e atendimento.</p> },
        { value: "curriculo", label: "Currículo", content: <p className="text-body text-soft-ink">Arquivo recebido ontem, com duas páginas.</p> },
        { value: "avaliacoes", label: "Avaliações", content: <p className="text-body text-soft-ink">Duas avaliações entregues, uma pendente.</p> },
      ]}
    />
  );
}

export const Padrao: StoryObj = {
  name: "Padrão",
  render: () => <Example />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Resumo" }));
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("tab", { name: "Currículo" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(canvas.getByText(/Arquivo recebido/)).toBeVisible());
  },
};
