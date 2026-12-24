import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { expect, waitFor } from "storybook/test";

import { IconTile } from "@/components/ui/icon-tile";
import { Skeleton } from "@/components/ui/skeleton";

import { ContentSwap } from "../motion/content-swap";
import { Replay } from "./replay";
import { candidates } from "./sample-data";

const meta = {
  title: "Movimento/Do esqueleto ao conteúdo",
  component: ContentSwap,
  tags: ["motion", "nova"],
  parameters: {
    docs: { description: { component: "O esqueleto some enquanto o conteúdo aparece no mesmo lugar, em 220 ms. Desenhe o esqueleto do tamanho do conteúdo, para nada pular embaixo." } },
  },
  args: { loading: true, skeleton: null, children: null },
} satisfies Meta<typeof ContentSwap>;

export default meta;
type Story = StoryObj<typeof meta>;

const [person] = candidates;

function Example() {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 1200);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="rounded-[var(--radius-card)] bg-pure-snow p-5 shadow-[var(--shadow-card)]">
      <ContentSwap
        loading={loading}
        skeleton={
          <div className="flex items-center gap-3">
            <Skeleton className="size-9" />
            <div className="grid gap-2 py-0.5"><Skeleton className="h-4 w-32" /><Skeleton className="h-3.5 w-44" /></div>
          </div>
        }
      >
        <div className="flex items-center gap-3">
          <IconTile icon={UserRound} size="lg" />
          <div><p className="text-body font-medium text-near-ink">{person.name}</p><p className="text-small text-soft-ink">{person.role}</p></div>
        </div>
      </ContentSwap>
    </div>
  );
}

export const Padrao: Story = {
  name: "Padrão",
  render: () => <Replay><Example /></Replay>,
  play: async ({ canvas }) => {
    const role = await canvas.findByText(person.role, undefined, { timeout: 3000 });
    await waitFor(() => expect(role).toBeVisible());
  },
};
