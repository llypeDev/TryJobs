import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { expect, waitFor } from "storybook/test";

import { Button } from "@/components/ui/button";

import { AnimatedList } from "../motion/animated-list";
import { candidates } from "./sample-data";

const meta = {
  title: "Movimento/Lista que muda",
  component: AnimatedList,
  tags: ["motion", "nova"],
  parameters: {
    docs: { description: { component: "Quem entra aparece, quem sai some e os outros deslizam para o novo lugar. Assim a pessoa vê o que mudou. Use uma chave estável por item, nunca a posição." } },
  },
} satisfies Meta<typeof AnimatedList>;

export default meta;

function Example() {
  const [shown, setShown] = useState<string[]>(["1", "2", "3"]);
  const next = candidates.find((person) => !shown.includes(person.id));
  return (
    <div className="grid w-[min(400px,calc(100vw-104px))] gap-4">
      <AnimatedList label="Entrevistas de hoje" items={shown} getKey={(id) => id}>
        {(id) => {
          const person = candidates.find((candidate) => candidate.id === id)!;
          return (
            <div className="flex items-center justify-between rounded-[var(--radius-inner)] border border-hairline bg-pure-snow py-1.5 pr-1.5 pl-4 text-body text-near-ink">
              {person.name}
              <Button variant="ghost" size="icon-sm" aria-label={`Tirar ${person.name}`} onClick={() => setShown(shown.filter((other) => other !== id))}><X /></Button>
            </div>
          );
        }}
      </AnimatedList>
      <Button variant="outline" size="sm" className="justify-self-start" disabled={!next} onClick={() => next && setShown([next.id, ...shown])}><Plus /> Incluir pessoa</Button>
    </div>
  );
}

export const Padrao: StoryObj = {
  name: "Padrão",
  render: () => <Example />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: `Tirar ${candidates[1].name}` }));
    await waitFor(() => expect(canvas.queryByText(candidates[1].name)).toBeNull());
    await userEvent.click(canvas.getByRole("button", { name: "Incluir pessoa" }));
    await expect(canvas.getAllByRole("listitem")).toHaveLength(3);
  },
};
