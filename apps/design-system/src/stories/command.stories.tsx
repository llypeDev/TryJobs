import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Briefcase, Plus, Settings, UserRound } from "lucide-react";
import { useState } from "react";
import { expect, screen } from "storybook/test";

import { Button } from "@/components/ui/button";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut } from "@/components/ui/command";

const meta = {
  title: "Componentes/Janelas e menus/Busca de comandos",
  component: Command,
  subcomponents: { CommandDialog, CommandGroup, CommandItem },
  parameters: {
    docs: { description: { component: "Uma busca que acha páginas, pessoas e ações pelo teclado. No TryJobs abre com Ctrl + K. As setas escolhem, Enter abre e Esc fecha. Quando nada combina, diga isso em vez de deixar a lista vazia." } },
  },
} satisfies Meta<typeof Command>;

export default meta;
type Story = StoryObj;

const list = (
  <CommandList>
    <CommandEmpty>Nada encontrado.</CommandEmpty>
    <CommandGroup heading="Ir para">
      <CommandItem><Briefcase /> Vagas</CommandItem>
      <CommandItem><UserRound /> Banco de talentos</CommandItem>
      <CommandItem><Settings /> Configurações</CommandItem>
    </CommandGroup>
    <CommandSeparator aria-hidden />
    <CommandGroup heading="Fazer">
      <CommandItem><Plus /> Criar vaga <CommandShortcut>N</CommandShortcut></CommandItem>
    </CommandGroup>
  </CommandList>
);

export const Padrao: Story = {
  name: "Padrão",
  render: () => (
    <div className="w-[min(440px,calc(100vw-104px))] overflow-hidden rounded-[var(--radius-card)] shadow-[var(--shadow-card)]">
      <Command label="Buscar"><CommandInput placeholder="Buscar páginas e ações" />{list}</Command>
    </div>
  ),
};

function InDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>Abrir a busca</Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Buscar" description="Páginas e ações">
        <CommandInput placeholder="Buscar páginas e ações" />
        {list}
      </CommandDialog>
    </>
  );
}

export const EmJanela: Story = {
  name: "Em uma janela",
  render: () => <InDialog />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Abrir a busca" }));
    await userEvent.type(await screen.findByPlaceholderText("Buscar páginas e ações"), "vaga");
    await expect(screen.queryByText("Configurações")).toBeNull();
    await userEvent.keyboard("{Escape}");
  },
};
