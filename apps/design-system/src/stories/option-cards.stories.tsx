import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Building2, House, MapPin } from "lucide-react";
import { useState } from "react";
import { expect } from "storybook/test";

import { OptionCards } from "../components/option-cards";

const meta = {
  title: "Componentes/Campos/Opções em cartão",
  component: OptionCards,
  tags: ["nova"],
  parameters: {
    docs: { description: { component: "Escolha única entre poucas opções que precisam de explicação. Para rótulos curtos, use o Controle segmentado; para listas longas, a Seleção. As setas do teclado trocam a opção." } },
  },
} satisfies Meta<typeof OptionCards>;

export default meta;

type Place = "presencial" | "hibrido" | "remoto";

function Example() {
  const [place, setPlace] = useState<Place>("hibrido");
  return (
    <OptionCards<Place>
      label="Local de trabalho"
      value={place}
      onValueChange={setPlace}
      className="w-[min(600px,calc(100vw-104px))]"
      options={[
        { value: "presencial", title: "Presencial", description: "Todos os dias na unidade", icon: Building2 },
        { value: "hibrido", title: "Híbrido", description: "Parte da semana em casa", icon: MapPin },
        { value: "remoto", title: "Remoto", description: "De qualquer lugar do Brasil", icon: House },
      ]}
    />
  );
}

export const Padrao: StoryObj = {
  name: "Padrão",
  render: () => <Example />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: /Remoto/ }));
    await expect(canvas.getByRole("radio", { name: /Remoto/ })).toBeChecked();
    await expect(canvas.getByRole("radio", { name: /Híbrido/ })).not.toBeChecked();
  },
};
