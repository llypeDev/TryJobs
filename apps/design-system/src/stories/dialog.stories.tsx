import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const meta = {
  title: "Componentes/Janelas e menus/Janela",
  component: Dialog,
  subcomponents: { DialogContent, DialogHeader, DialogFooter },
  parameters: {
    docs: {
      story: { inline: false, height: "420px" },
      description: { component: "Para uma decisão ou um formulário curto. Larguras de 400, 480 (padrão), 640 e 860 px, com 24 px de espaço interno. O fundo escurece 30% no tema claro e 60% no escuro, sem desfoque. Uma janela nunca abre outra." },
    },
  },
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = {
  name: "Padrão",
  render: () => (
    <Dialog defaultOpen>
      <DialogTrigger asChild><Button>Nova etapa</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nova etapa</DialogTitle>
          <DialogDescription>Ela entra no fim do processo desta vaga.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="etapa">Nome da etapa</Label>
          <Input id="etapa" placeholder="Entrevista com o gestor" />
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
          <DialogClose asChild><Button>Criar etapa</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};
