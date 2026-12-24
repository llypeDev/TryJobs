import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { UserRound } from "lucide-react";
import { expect, screen } from "storybook/test";

import { IconTile } from "@/components/ui/icon-tile";
import { StatusPill } from "@/components/ui/status-pill";

import { HoverCard, HoverCardContent, HoverCardTrigger } from "../components/hover-card";
import { candidates } from "./sample-data";

const meta = {
  title: "Componentes/Janelas e menus/Cartão ao passar o mouse",
  component: HoverCard,
  subcomponents: { HoverCardTrigger, HoverCardContent },
  tags: ["nova"],
  parameters: {
    docs: { description: { component: "Uma prévia do que está atrás de um link. Abre com o mouse parado por 300 ms ou com o foco do teclado, e não abre no toque. Tudo o que aparece aqui também precisa estar na página do link." } },
  },
} satisfies Meta<typeof HoverCard>;

export default meta;

const [person] = candidates;

export const Padrao: StoryObj = {
  name: "Padrão",
  render: () => (
    <p className="text-body text-near-ink">
      Entrevista com{" "}
      <HoverCard openDelay={0}>
        <HoverCardTrigger href="#pessoa" className="rounded-[4px] font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          {person.name}
        </HoverCardTrigger>
        <HoverCardContent>
          <div className="flex items-start gap-3">
            <IconTile icon={UserRound} size="lg" />
            <div className="min-w-0">
              <p className="text-body font-medium">{person.name}</p>
              <p className="text-small text-soft-ink">{person.role}</p>
              <p className="mt-2"><StatusPill tone={person.tone}>{person.stage}</StatusPill></p>
            </div>
          </div>
        </HoverCardContent>
      </HoverCard>{" "}
      na quinta-feira.
    </p>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.hover(canvas.getByRole("link", { name: person.name }));
    await expect(await screen.findByText(person.role)).toBeInTheDocument();
  },
};
