import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect } from "storybook/test";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { candidates } from "./sample-data";

const meta = {
  title: "Movimento/Efeitos rápidos",
  tags: ["motion", "nova"],
  parameters: {
    docs: { description: { component: "Três classes CSS, sem JavaScript: `motion-shake` recusa uma resposta, `motion-pop` marca algo que acabou de acontecer e `motion-highlight` mostra por 1,2 s qual linha mudou. Funcionam em qualquer tecnologia com `tryjobs.motion.css`." } },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj;

function Refused() {
  const [attempts, setAttempts] = useState(0);
  const failed = attempts > 0;
  return (
    <form noValidate className="grid w-[min(320px,calc(100vw-104px))] gap-1.5" onSubmit={(event) => { event.preventDefault(); setAttempts(attempts + 1); }}>
      <Label htmlFor="codigo">Código de acesso</Label>
      <div key={attempts} className={failed ? "motion-shake flex gap-2" : "flex gap-2"}>
        <Input id="codigo" defaultValue="000000" aria-invalid={failed} aria-describedby={failed ? "codigo-erro" : undefined} />
        <Button type="submit">Entrar</Button>
      </div>
      {failed ? <p id="codigo-erro" role="alert" className="text-small text-danger-ink">Código incorreto. Confira o e-mail e tente de novo.</p> : null}
    </form>
  );
}

export const Recusa: Story = {
  name: "Resposta recusada",
  render: () => <Refused />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Entrar" }));
    await expect(await canvas.findByRole("alert")).toBeVisible();
  },
};

function Counter() {
  const [count, setCount] = useState(2);
  return (
    <div className="flex items-center gap-4">
      <span className="inline-flex items-center gap-2 text-body text-near-ink">
        Mensagens
        <span key={count} className="motion-pop grid h-5 min-w-5 place-items-center rounded-full bg-chartreuse-signal px-1.5 text-micro font-medium text-chartreuse-ink tabular-nums">{count}</span>
      </span>
      <Button variant="outline" size="sm" onClick={() => setCount(count + 1)}>Receber mensagem</Button>
    </div>
  );
}

export const Novidade: Story = { name: "Algo que acabou de acontecer", render: () => <Counter /> };

function Saved() {
  const [saved, setSaved] = useState({ id: "", count: 0 });
  return (
    <ul className="w-[min(420px,calc(100vw-104px))] divide-y divide-hairline rounded-[var(--radius-card)] bg-pure-snow px-2 shadow-[var(--shadow-card)]">
      {candidates.slice(0, 3).map((person) => (
        <li key={saved.id === person.id ? `${person.id}-${saved.count}` : person.id} className={`flex items-center justify-between rounded-[var(--radius-sm)] px-3 py-2 text-body text-near-ink ${saved.id === person.id ? "motion-highlight" : ""}`}>
          {person.name}
          <Button variant="ghost" size="sm" aria-label={`Salvar ${person.name}`} onClick={() => setSaved({ id: person.id, count: saved.count + 1 })}>Salvar</Button>
        </li>
      ))}
    </ul>
  );
}

export const LinhaSalva: Story = {
  name: "Linha que mudou",
  render: () => <Saved />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: `Salvar ${candidates[1].name}` }));
    await expect(canvas.getAllByRole("listitem")[1]).toHaveClass("motion-highlight");
  },
};
