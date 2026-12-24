import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const meta = {
  title: "Componentes/Navegação/Abas e caminho",
  component: Tabs,
  subcomponents: { TabsList, TabsTrigger, Breadcrumb },
  parameters: {
    docs: { description: { component: "As abas dividem o conteúdo de um mesmo registro. Use `line` logo abaixo do título da página e `default` dentro de um cartão. O caminho mostra onde a pessoa está quando há mais de dois níveis." } },
  },
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Linha: Story = {
  render: () => (
    <Tabs defaultValue="candidatos" className="w-[min(520px,calc(100vw-104px))]">
      <TabsList variant="line">
        <TabsTrigger value="candidatos" count={12}>Candidatos</TabsTrigger>
        <TabsTrigger value="descricao">Descrição</TabsTrigger>
        <TabsTrigger value="equipe">Equipe</TabsTrigger>
      </TabsList>
      <TabsContent value="candidatos" className="pt-3 text-body text-soft-ink">Lista de candidatos da vaga.</TabsContent>
      <TabsContent value="descricao" className="pt-3 text-body text-soft-ink">Texto publicado na página de vagas.</TabsContent>
      <TabsContent value="equipe" className="pt-3 text-body text-soft-ink">Quem participa da seleção.</TabsContent>
    </Tabs>
  ),
};

export const DentroDeCartao: Story = {
  name: "Dentro de cartão",
  render: () => (
    <Tabs defaultValue="semana">
      <TabsList>
        <TabsTrigger value="semana">Semana</TabsTrigger>
        <TabsTrigger value="mes">Mês</TabsTrigger>
      </TabsList>
      <TabsContent value="semana" className="text-body text-soft-ink">7 entrevistas</TabsContent>
      <TabsContent value="mes" className="text-body text-soft-ink">31 entrevistas</TabsContent>
    </Tabs>
  ),
};

export const Caminho: Story = {
  render: () => (
    <Breadcrumb aria-label="Caminho">
      <BreadcrumbList>
        <BreadcrumbItem><BreadcrumbLink href="#">Configurações</BreadcrumbLink></BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem><BreadcrumbLink href="#">Equipe</BreadcrumbLink></BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem><BreadcrumbPage>Permissões</BreadcrumbPage></BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  ),
};
