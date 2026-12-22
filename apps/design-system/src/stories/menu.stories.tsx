import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Copy, MoreHorizontal, Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const meta = {
  title: "Componentes/Janelas e menus/Menu",
  component: DropdownMenu,
  subcomponents: { DropdownMenuContent, DropdownMenuItem },
  parameters: {
    docs: {
      story: { inline: false, height: "280px" },
      description: { component: "Ações sobre um item, em superfície branca com raio de 12 e `shadow-float`. A mais usada vem primeiro, e a que apaga vem por último, em vermelho e separada por uma linha. Cada item tem ícone e verbo." },
    },
  },
} satisfies Meta<typeof DropdownMenu>;

export default meta;

export const Padrao: StoryObj<typeof meta> = {
  name: "Padrão",
  render: () => (
    <DropdownMenu defaultOpen modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Ações da vaga"><MoreHorizontal /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuLabel>Vaga</DropdownMenuLabel>
        <DropdownMenuItem><Pencil /> Editar</DropdownMenuItem>
        <DropdownMenuItem><Copy /> Duplicar</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive"><Trash2 /> Excluir vaga</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
};
