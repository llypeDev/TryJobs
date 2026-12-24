import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect } from "storybook/test";

import { TagInput } from "../components/tag-input";

const meta = {
  title: "Componentes/Campos/Etiquetas",
  component: TagInput,
  tags: ["nova"],
  parameters: {
    docs: { description: { component: "Vários valores curtos no mesmo campo, como habilidades ou cidades. Enter ou vírgula adiciona, Backspace no campo vazio tira a última. Um valor repetido não entra de novo: o que já está lá balança." } },
  },
  args: { label: "Habilidades", value: [], onValueChange: () => undefined },
} satisfies Meta<typeof TagInput>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example({ initial }: { initial: string[] }) {
  const [skills, setSkills] = useState(initial);
  return <TagInput className="w-[min(420px,calc(100vw-104px))]" label="Habilidades" placeholder="Ex.: atendimento" value={skills} onValueChange={setSkills} />;
}

export const Padrao: Story = {
  name: "Padrão",
  render: () => <Example initial={["Atendimento", "Excel"]} />,
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole("textbox", { name: "Habilidades" });
    await userEvent.type(field, "Vendas{Enter}excel{Enter}");
    await expect(canvas.getByRole("button", { name: "Remover Vendas" })).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: /^Remover/ })).toHaveLength(3);
    await expect(canvas.getByText("Excel já está na lista")).toBeInTheDocument();
  },
};
export const Vazio: Story = { render: () => <Example initial={[]} /> };
