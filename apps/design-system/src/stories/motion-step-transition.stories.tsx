import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, waitFor } from "storybook/test";

import { Button } from "@/components/ui/button";

import { Stepper } from "../components/stepper";
import { StepTransition } from "../motion/step-transition";

const meta = {
  title: "Movimento/Telas de um assistente",
  component: StepTransition,
  tags: ["motion", "nova"],
  parameters: {
    docs: { description: { component: "Avançar traz a próxima tela da direita; voltar traz a anterior da esquerda. O sentido ajuda a saber onde se está. Combine com Passos." } },
  },
  args: { step: 0, children: null },
} satisfies Meta<typeof StepTransition>;

export default meta;
type Story = StoryObj<typeof meta>;

const steps = [
  { id: "dados", title: "Dados", text: "Cargo, unidade e tipo de contrato." },
  { id: "etapas", title: "Etapas", text: "Triagem, entrevista e proposta." },
  { id: "divulgar", title: "Divulgação", text: "Página de carreiras e portais de emprego." },
];

function Example() {
  const [step, setStep] = useState(0);
  return (
    <div className="grid w-[min(480px,calc(100vw-104px))] gap-6 rounded-[var(--radius-card)] bg-pure-snow p-5 shadow-[var(--shadow-card)]">
      <Stepper label="Criar vaga" steps={steps} current={step} />
      <StepTransition step={step}>
        <h2 className="text-title font-semibold text-near-ink">{steps[step].title}</h2>
        <p className="mt-1 text-body text-soft-ink">{steps[step].text}</p>
      </StepTransition>
      <div className="flex justify-between">
        <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Voltar</Button>
        <Button disabled={step === steps.length - 1} onClick={() => setStep(step + 1)}>Avançar</Button>
      </div>
    </div>
  );
}

export const Padrao: Story = {
  name: "Padrão",
  render: () => <Example />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Avançar" }));
    await waitFor(() => expect(canvas.getByRole("heading", { name: "Etapas" })).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Voltar" }));
    await waitFor(() => expect(canvas.getByRole("heading", { name: "Dados" })).toBeVisible());
  },
};
