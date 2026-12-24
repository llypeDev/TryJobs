import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { RichTextEditor } from "@/components/ui/RichTextEditor";

const meta = {
  title: "Componentes/Campos/Editor de texto",
  component: RichTextEditor,
  parameters: {
    docs: { description: { component: "Texto com negrito, lista e link, para descrição de vaga e modelo de e-mail. Devolve HTML: limpe no servidor antes de guardar ou mostrar. `label` é o nome que o leitor de tela lê: use o texto do rótulo do campo." } },
  },
  args: {
    label: "Sobre a vaga",
    defaultValue: "<p>Você vai cuidar dos relatórios da <strong>área comercial</strong>.</p><ul><li>Montar painéis</li><li>Conferir dados com as lojas</li></ul>",
    placeholder: "Descreva a vaga",
  },
  decorators: [(Story) => <div className="w-[min(560px,calc(100vw-104px))]"><Story /></div>],
} satisfies Meta<typeof RichTextEditor>;

export default meta;

export const Padrao: StoryObj<typeof meta> = { name: "Padrão" };
