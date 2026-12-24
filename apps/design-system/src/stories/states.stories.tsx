import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Briefcase } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { SuccessState } from "@/components/ui/success-state";

const meta = {
  title: "Componentes/Avisos/Vazio, carregando e concluído",
  component: EmptyState,
  subcomponents: { SuccessState, Skeleton },
  parameters: {
    docs: { description: { component: "O estado vazio diz o que vai aparecer ali e o que fazer para começar. O esqueleto tem a forma do conteúdo que está chegando. O concluído tem uma ilustração, uma frase e um botão." } },
  },
  args: { title: "Nenhuma vaga ainda", description: "Crie a primeira vaga para começar a receber candidaturas." },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Vazio: Story = {
  render: (args) => <div className="w-[min(560px,calc(100vw-104px))]"><EmptyState {...args} icon={Briefcase} action={<Button>Criar vaga</Button>} /></div>,
};

export const SemResultado: Story = {
  name: "Sem resultado",
  render: () => (
    <div className="w-[min(560px,calc(100vw-104px))]">
      <EmptyState variant="filtered" title="Nenhuma vaga com esses filtros" description="Limpe os filtros para ver todas." action={<Button variant="outline">Limpar filtros</Button>} />
    </div>
  ),
};

export const Carregando: Story = {
  render: () => (
    <Card className="w-[min(440px,calc(100vw-104px))]" aria-busy="true">
      <CardContent className="grid gap-3">
        {[0, 1, 2].map((line) => (
          <div key={line} className="flex items-center gap-3">
            <Skeleton className="size-9 rounded-full" />
            <div className="grid flex-1 gap-2"><Skeleton className="h-3.5 w-1/2" /><Skeleton className="h-3 w-1/3" /></div>
          </div>
        ))}
      </CardContent>
    </Card>
  ),
};

export const Concluido: Story = {
  name: "Concluído",
  render: () => <SuccessState title="Vaga publicada" description="Ela já aparece na página de vagas." action={<Button>Ver página</Button>} />,
};
