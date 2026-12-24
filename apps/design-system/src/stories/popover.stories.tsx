import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { HelpCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const meta = {
  title: "Componentes/Janelas e menus/Balão e dica",
  component: Popover,
  subcomponents: { PopoverContent, Tooltip, TooltipContent },
  parameters: {
    docs: {
      story: { inline: false, height: "240px" },
      description: { component: "A dica nomeia um botão de ícone e aparece com o mouse ou com o foco. O balão abre com um clique e pode ter texto e controles. Informação necessária para trabalhar fica na tela, não escondida em um dos dois." },
    },
  },
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Balao: Story = {
  name: "Balão",
  render: () => (
    <Popover defaultOpen>
      <PopoverTrigger asChild><Button variant="outline">Como a nota é calculada</Button></PopoverTrigger>
      <PopoverContent aria-label="Nota do candidato">
        <PopoverHeader>
          <PopoverTitle>Nota do candidato</PopoverTitle>
          <PopoverDescription>Média das avaliações enviadas pelos entrevistadores.</PopoverDescription>
        </PopoverHeader>
      </PopoverContent>
    </Popover>
  ),
};

export const Dica: Story = {
  render: () => (
    <Tooltip defaultOpen>
      <TooltipTrigger asChild><Button variant="ghost" size="icon" aria-label="Ajuda"><HelpCircle /></Button></TooltipTrigger>
      <TooltipContent>Ajuda</TooltipContent>
    </Tooltip>
  ),
};
