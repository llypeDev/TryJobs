import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";

const meta = {
  title: "Componentes/Janelas e menus/Gaveta",
  component: Sheet,
  subcomponents: { SheetContent, SheetHeader, SheetFooter },
  parameters: {
    docs: { description: { component: "Painel que entra pela borda da tela para filtros e ajustes rápidos. Com `bottom-on-mobile`, no celular sobe de baixo e fecha ao arrastar a alça. Para ver um registro inteiro, use o Painel lateral." } },
  },
} satisfies Meta<typeof Sheet>;

export default meta;

export const Padrao: StoryObj = {
  name: "Padrão",
  render: () => (
    <Sheet mobilePresentation="bottom-on-mobile">
      <SheetTrigger asChild><Button variant="outline">Filtros</Button></SheetTrigger>
      <SheetContent>
        <SheetHeader><SheetTitle>Filtros</SheetTitle><SheetDescription>Valem só para esta lista.</SheetDescription></SheetHeader>
        <div className="grid gap-4 px-5">
          <div className="flex items-center justify-between"><Label htmlFor="so-novos">Só candidaturas novas</Label><Switch id="so-novos" defaultChecked /></div>
          <div className="flex items-center justify-between"><Label htmlFor="com-curriculo">Só com currículo</Label><Switch id="com-curriculo" /></div>
        </div>
        <SheetFooter><SheetClose asChild><Button>Ver candidatos</Button></SheetClose></SheetFooter>
      </SheetContent>
    </Sheet>
  ),
};
