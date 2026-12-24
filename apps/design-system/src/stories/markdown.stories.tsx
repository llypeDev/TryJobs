import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CodeBlock, CodeBlockCode } from "@/components/ui/code-block";
import { Markdown } from "@/components/ui/markdown";

const meta = {
  title: "Componentes/Dados/Texto formatado e código",
  component: Markdown,
  subcomponents: { CodeBlock, CodeBlockCode },
  parameters: {
    docs: { description: { component: "Mostra a resposta da IA escrita em Markdown, com listas, tabelas e código. O texto entra em partes sem redesenhar o que já apareceu." } },
  },
  args: { children: "" },
} satisfies Meta<typeof Markdown>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = {
  name: "Padrão",
  args: {
    className: "w-[min(520px,calc(100vw-104px))] text-body text-near-ink [&_li]:ml-5 [&_li]:list-disc [&_p]:mb-2",
    children: "Três pessoas têm **experiência com atendimento**:\n\n- Ana Exemplo, três anos\n- Carla Teste, dois anos\n- Davi Amostra, um ano",
  },
};
export const Codigo: Story = {
  name: "Código",
  render: () => (
    <div className="w-[min(520px,calc(100vw-104px))]">
      <CodeBlock><CodeBlockCode language="json" code={'{\n  "vaga": "Analista de dados",\n  "situacao": "aberta"\n}'} /></CodeBlock>
    </div>
  ),
};
