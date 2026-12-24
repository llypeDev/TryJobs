import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { FileText, Mail, Webhook } from "lucide-react";

import { BrandTile } from "@/components/ui/brand-tile";

const meta = {
  title: "Componentes/Dados/Marca de terceiro",
  component: BrandTile,
  parameters: {
    docs: { description: { component: "Fundo para o logotipo de outra empresa ou de um tipo de arquivo. Continua branco no tema escuro, porque os logotipos são feitos para fundo claro. Para ícone do próprio sistema, use o quadro de ícone dos cartões." } },
  },
  args: { logo: Mail },
} satisfies Meta<typeof BrandTile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão" };
export const Tamanhos: Story = {
  render: () => (
    <div className="flex items-end gap-4">
      <BrandTile size="sm" logo={Mail} /><BrandTile size="md" logo={FileText} /><BrandTile size="lg" logo={Webhook} /><BrandTile size="xl" surface="dark" logo={Webhook} />
    </div>
  ),
};
