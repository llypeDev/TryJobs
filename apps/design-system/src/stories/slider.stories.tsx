import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect } from "storybook/test";

import { Slider } from "../components/slider";

const meta = {
  title: "Componentes/Campos/Controle deslizante",
  component: Slider,
  tags: ["nova"],
  parameters: {
    docs: { description: { component: "Um valor aproximado dentro de um intervalo, com o número sempre escrito. As setas do teclado mudam um passo. Quando o valor precisa ser exato, use um campo de texto." } },
  },
  args: { label: "Distância da unidade", value: 30, onValueChange: () => undefined },
} satisfies Meta<typeof Slider>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example() {
  const [distance, setDistance] = useState(30);
  return <Slider className="w-[min(360px,calc(100vw-104px))]" label="Distância da unidade" value={distance} onValueChange={setDistance} step={5} format={(km) => `${km} km`} />;
}

export const Padrao: Story = {
  name: "Padrão",
  render: () => <Example />,
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole("slider", { name: "Distância da unidade" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByText("35 km")).toBeVisible();
  },
};
export const Desativado: Story = { args: { disabled: true, className: "w-[min(360px,calc(100vw-104px))]" } };
