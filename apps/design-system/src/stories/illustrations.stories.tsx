import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Briefcase } from "lucide-react";

import { SpotEmpty, SpotIcon, SpotInfo, SpotSuccess, SpotTrash, SpotWarning } from "@/components/ui/spot-illustrations";

const meta = {
  title: "Componentes/Avisos/Ilustrações",
  component: SpotIcon,
  parameters: {
    docs: { description: { component: "Desenhos pequenos para tela vazia, conclusão e confirmação. Usam as cores dos tokens, então acompanham o tema. Uma por tela, sempre com o texto ao lado: sozinha, ela não diz nada." } },
  },
  args: { icon: Briefcase },
} satisfies Meta<typeof SpotIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

const all = { Concluído: SpotSuccess, Vazio: SpotEmpty, Informação: SpotInfo, Atenção: SpotWarning, Exclusão: SpotTrash };

export const Padrao: Story = {
  name: "Todas",
  render: () => (
    <div className="flex flex-wrap justify-center gap-8">
      {Object.entries(all).map(([name, Drawing]) => (
        <figure key={name} className="grid justify-items-center gap-2"><Drawing /><figcaption className="text-small text-soft-ink">{name}</figcaption></figure>
      ))}
    </div>
  ),
};
export const ComIcone: Story = { name: "Com qualquer ícone" };
