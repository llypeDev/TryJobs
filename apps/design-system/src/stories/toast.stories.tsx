import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";

const meta = {
  title: "Componentes/Avisos/Aviso rápido",
  component: Toaster,
  parameters: {
    docs: {
      story: { inline: false, height: "240px" },
      description: { component: "Pílula escura no rodapé, no centro, que some sozinha. Confirma algo que a pessoa acabou de fazer. A situação aparece só no ícone. Um erro que exige ação fica na tela, em um Bloco de aviso." },
    },
  },
} satisfies Meta<typeof Toaster>;

export default meta;

export const Padrao: StoryObj<typeof meta> = {
  name: "Padrão",
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => toast.success("Vaga salva")}>Sucesso</Button>
      <Button variant="outline" onClick={() => toast.error("Não foi possível salvar a vaga")}>Erro</Button>
      <Button variant="outline" onClick={() => toast("Vaga arquivada", { action: { label: "Desfazer", onClick: () => undefined } })}>Com ação</Button>
      <Toaster />
    </div>
  ),
};
