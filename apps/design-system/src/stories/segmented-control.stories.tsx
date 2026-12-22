import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { KanbanSquare, List } from "lucide-react";
import { useState } from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";

const meta = {
  title: "Componentes/Ações/Controle segmentado",
  component: SegmentedControl,
  parameters: {
    docs: { description: { component: "Escolha única entre duas a quatro opções curtas, sempre à vista. Com mais opções, use Seleção. As setas do teclado trocam a opção." } },
  },
} satisfies Meta<typeof SegmentedControl>;

export default meta;

function Example() {
  const [view, setView] = useState<"lista" | "quadro">("lista");
  return (
    <SegmentedControl
      aria-label="Modo de exibição"
      value={view}
      onValueChange={setView}
      options={[
        { value: "lista", label: "Lista", icon: List },
        { value: "quadro", label: "Quadro", icon: KanbanSquare },
      ]}
    />
  );
}

export const Padrao: StoryObj = { name: "Padrão", render: () => <Example /> };
