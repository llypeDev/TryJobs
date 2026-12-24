import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { FieldBox, fieldBoxControlClassName } from "@/components/ui/field-box";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const meta = {
  title: "Componentes/Campos/Campo em caixa",
  component: FieldBox,
  parameters: {
    docs: { description: { component: "O rótulo fica dentro da borda, acima do valor. É o campo do editor de vagas, onde há muitos campos na mesma tela. Nas outras telas, use o rótulo acima do campo." } },
  },
  args: { label: "Cargo", htmlFor: "cargo", children: <Input id="cargo" defaultValue="Analista de dados" className={fieldBoxControlClassName} /> },
  decorators: [(Story) => <div className="w-[min(400px,calc(100vw-104px))]"><Story /></div>],
} satisfies Meta<typeof FieldBox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão", args: { hint: "Como aparece na página de carreiras." } };
export const TextoLongo: Story = {
  name: "Texto longo",
  args: { label: "Resumo", htmlFor: "resumo-vaga", children: <Textarea id="resumo-vaga" rows={3} defaultValue="Cuidar dos relatórios da área comercial." className={fieldBoxControlClassName} /> },
};
export const ComErro: Story = {
  name: "Com erro",
  args: { htmlFor: "cargo-erro", error: "Informe o cargo.", children: <Input id="cargo-erro" aria-invalid className={fieldBoxControlClassName} /> },
};
