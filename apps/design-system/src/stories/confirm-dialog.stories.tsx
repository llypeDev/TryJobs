import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog, type ConfirmDialogProps } from "@/components/ui/confirm-dialog";

function Example(props: Partial<ConfirmDialogProps>) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>Abrir de novo</Button>
      <ConfirmDialog title="" {...props} open={open} onOpenChange={setOpen} onConfirm={() => undefined} />
    </>
  );
}

const meta = {
  title: "Componentes/Janelas e menus/Confirmação",
  component: ConfirmDialog,
  parameters: {
    docs: {
      story: { inline: false, height: "360px" },
      description: { component: "Obrigatória antes de apagar, enviar a alguém ou fazer algo sem volta. O título é uma pergunta com o nome do item, o texto conta a consequência e o botão repete o verbo. Quando o estrago é grande, `requireAck` exige marcar uma caixa." },
    },
  },
  args: { open: true, onOpenChange: () => undefined, onConfirm: () => undefined, title: "" },
  render: (args) => <Example {...args} />,
} satisfies Meta<typeof ConfirmDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Excluir: Story = {
  args: {
    tone: "destructive",
    title: "Excluir a vaga Analista de dados?",
    description: "As 12 candidaturas também serão excluídas. Não dá para desfazer.",
    confirmLabel: "Excluir vaga",
  },
};

export const ComConfirmacaoExtra: Story = {
  name: "Com confirmação extra",
  args: { ...Excluir.args, requireAck: "Entendo que as candidaturas serão perdidas" },
};

export const Atencao: Story = {
  name: "Atenção",
  args: {
    tone: "warning",
    title: "Enviar a mensagem para 48 pessoas?",
    description: "O envio começa agora e não pode ser cancelado.",
    confirmLabel: "Enviar mensagem",
  },
};
