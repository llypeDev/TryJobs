import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { DropOverlay, DropZone } from "@/components/ui/drop-zone";

const meta = {
  title: "Componentes/Campos/Envio de arquivo",
  component: DropZone,
  subcomponents: { DropOverlay },
  parameters: {
    docs: { description: { component: "Arraste ou clique para escolher o arquivo. Diga o formato e o tamanho aceitos antes, e troque o título pelo nome do arquivo depois. A conferência e o envio ficam com a tela." } },
  },
  args: { onFiles: () => undefined, accept: "application/pdf", hint: "PDF de até 10 MB" },
  decorators: [(Story) => <div className="w-[min(420px,calc(100vw-104px))]"><Story /></div>],
} satisfies Meta<typeof DropZone>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão" };
export const Escolhido: Story = { name: "Arquivo escolhido", args: { title: "curriculo-exemplo.pdf", hint: "240 KB" } };
export const PaginaInteira: Story = {
  name: "Soltar na página",
  render: () => (
    <div className="relative h-56 rounded-[var(--radius-card)] bg-pure-snow">
      <DropOverlay active>Solte os currículos para importar</DropOverlay>
    </div>
  ),
};
