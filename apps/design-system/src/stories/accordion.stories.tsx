import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor } from "storybook/test";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../components/accordion";

const meta = {
  title: "Componentes/Navegação/Acordeão",
  component: Accordion,
  tags: ["nova"],
  parameters: {
    docs: { description: { component: "Perguntas ou seções que abrem no lugar. Use quando a pessoa precisa de uma ou duas respostas, não de todas. Não esconda aqui um campo obrigatório nem um erro." } },
  },
} satisfies Meta<typeof Accordion>;

export default meta;

const questions = [
  { id: "prazo", title: "Quanto tempo a vaga fica aberta?", text: "Até você encerrar a vaga. Você pode definir uma data de encerramento na configuração." },
  { id: "equipe", title: "Quem recebe os avisos?", text: "A pessoa responsável pela vaga e quem foi incluído na equipe de contratação." },
  { id: "copia", title: "Posso copiar uma vaga antiga?", text: "Sim. A cópia leva a descrição e as etapas, sem os candidatos." },
];

export const Padrao: StoryObj = {
  name: "Padrão",
  render: () => (
    <Accordion type="single" collapsible className="w-[min(480px,calc(100vw-104px))]">
      {questions.map((question) => (
        <AccordionItem key={question.id} value={question.id}>
          <AccordionTrigger>{question.title}</AccordionTrigger>
          <AccordionContent>{question.text}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: questions[0].title }));
    await expect(await canvas.findByText(questions[0].text)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: questions[1].title }));
    await waitFor(() => expect(canvas.queryByText(questions[0].text)).toBeNull());
  },
};
