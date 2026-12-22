import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusPill } from "@/components/ui/status-pill";
import { UserAvatar } from "@/components/ui/UserAvatar";

const meta = {
  title: "Componentes/Navegação/Título da página",
  component: PageHeader,
  parameters: {
    layout: "padded",
    docs: { description: { component: "Abre toda tela: título em 28 px à esquerda e ações à direita. Em uma página de detalhe, traz o link de voltar, a situação e uma linha com os dados principais." } },
  },
  args: { title: "Vagas" },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Lista: Story = {
  args: {
    title: "Vagas",
    description: "Tudo o que está aberto, em rascunho ou encerrado.",
    actions: (
      <>
        <Button variant="outline">Exportar</Button>
        <Button>Criar vaga</Button>
      </>
    ),
  },
};

export const Detalhe: Story = {
  args: {
    back: { href: "/" as never, label: "Candidatos" },
    leading: <UserAvatar name="Ana Exemplo" size="lg" />,
    title: "Ana Exemplo",
    status: <StatusPill tone="info">Entrevista</StatusPill>,
    meta: ["Analista de dados", "Cidade Modelo", "Há 2 dias na etapa"],
    actions: <Button>Avançar etapa</Button>,
  },
};
