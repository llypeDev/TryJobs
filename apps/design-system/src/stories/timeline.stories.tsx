import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { CalendarCheck, FileText, MessageSquare, UserPlus } from "lucide-react";

import { Timeline, TimelineItem } from "../components/timeline";

const meta = {
  title: "Componentes/Dados/Linha do tempo",
  component: Timeline,
  subcomponents: { TimelineItem },
  tags: ["nova"],
  parameters: {
    docs: { description: { component: "O histórico de um registro, do mais novo para o mais antigo. Cada item diz quem fez o quê e quando. A data também vai em formato de máquina, em `dateTime`." } },
  },
} satisfies Meta<typeof Timeline>;

export default meta;

export const Padrao: StoryObj = {
  name: "Padrão",
  render: () => (
    <Timeline label="Histórico de Ana Exemplo" className="w-[min(480px,calc(100vw-104px))]">
      <TimelineItem icon={CalendarCheck} title="Entrevista marcada" time="Hoje, 14:20" dateTime="2026-03-02T14:20">
        Com Bruno Modelo, na quinta-feira às 10:00.
      </TimelineItem>
      <TimelineItem icon={MessageSquare} title="Comentário de Carla Teste" time="Hoje, 09:05" dateTime="2026-03-02T09:05">
        Boa experiência com atendimento. Sugiro avançar.
      </TimelineItem>
      <TimelineItem icon={FileText} title="Currículo lido" time="Ontem, 18:42" dateTime="2026-03-01T18:42" />
      <TimelineItem icon={UserPlus} title="Candidatura recebida" time="Ontem, 18:40" dateTime="2026-03-01T18:40">
        Pela página de carreiras.
      </TimelineItem>
    </Timeline>
  ),
};
