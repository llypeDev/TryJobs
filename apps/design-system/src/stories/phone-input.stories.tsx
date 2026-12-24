import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, within } from "storybook/test";

import { Label } from "@/components/ui/label";
import { PhoneInput } from "@/components/ui/PhoneInput";

const meta = {
  title: "Componentes/Campos/Telefone",
  component: PhoneInput,
  parameters: {
    docs: { description: { component: "Telefone com o código do país. Um número colado com `+` já escolhe o país. Informe o país da vaga para a lista começar nele. Ligue o rótulo ao número com `id`." } },
  },
  args: { value: "+5551900000000", onChange: () => undefined, defaultCountry: "BR" },
} satisfies Meta<typeof PhoneInput>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example({ initial }: { initial: string }) {
  const [phone, setPhone] = useState(initial);
  return (
    <div className="w-[min(288px,calc(100vw-104px))] space-y-1.5">
      <Label htmlFor="telefone">Telefone</Label>
      <PhoneInput id="telefone" value={phone} onChange={setPhone} defaultCountry="BR" />
    </div>
  );
}

export const Padrao: Story = {
  name: "Padrão",
  render: (args) => <Example initial={args.value} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Telefone")).toHaveValue("51900000000");
    await expect(canvas.getByRole("button", { name: /Brasil, \+55$/ })).toBeInTheDocument();
  },
};
export const Vazio: Story = { render: () => <Example initial="" /> };
