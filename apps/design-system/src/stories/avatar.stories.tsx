import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { UserAvatar } from "@/components/ui/UserAvatar";

const meta = {
  title: "Componentes/Dados/Foto da pessoa",
  component: UserAvatar,
  parameters: { docs: { description: { component: "Foto redonda em 28, 36, 48 ou 64 px. Sem foto, mostra as iniciais em branco sobre uma cor que sai do nome, sempre a mesma. O nome da pessoa aparece sempre ao lado." } } },
  args: { name: "Ana Exemplo", size: "md" },
} satisfies Meta<typeof UserAvatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: "Padrão" };

export const Tamanhos: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      {(["sm", "md", "lg", "xl"] as const).map((size) => <UserAvatar key={size} name="Ana Exemplo" size={size} />)}
    </div>
  ),
};

export const Cores: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      {["Ana Exemplo", "Bruno Modelo", "Carla Teste", "Davi Amostra", "Elisa Padrão", "Fábio Ensaio", "Gabi Esboço", "Hugo Rascunho", "Iara Molde", "João Protótipo", "Lia Referência", "Nina Croqui"].map((name) => <UserAvatar key={name} name={name} />)}
    </div>
  ),
};
