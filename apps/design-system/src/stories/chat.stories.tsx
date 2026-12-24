import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ArrowUp } from "lucide-react";
import { useState } from "react";
import { expect } from "storybook/test";

import { Button } from "@/components/ui/button";
import { ChatContainerContent, ChatContainerRoot } from "@/components/ui/chat-container";
import { PromptInput, PromptInputActions, PromptInputTextarea } from "@/components/ui/prompt-input";

const meta = {
  title: "Componentes/Ações/Conversa com a IA",
  component: PromptInput,
  subcomponents: { ChatContainerRoot, PromptInputTextarea },
  parameters: {
    docs: { description: { component: "A lista acompanha a última mensagem sozinha e para quando a pessoa rola para cima. O campo cresce com o texto. Enter envia e Shift + Enter quebra a linha." } },
  },
  args: { children: null },
} satisfies Meta<typeof PromptInput>;

export default meta;
type Story = StoryObj<typeof meta>;

function Example() {
  const [text, setText] = useState("");
  const [messages, setMessages] = useState([
    { id: 1, mine: true, text: "Quem tem experiência com atendimento?" },
    { id: 2, mine: false, text: "Ana Exemplo e Carla Teste. As duas passaram pela triagem." },
  ]);
  const send = () => {
    if (!text.trim()) return;
    setMessages([...messages, { id: messages.length + 1, mine: true, text: text.trim() }]);
    setText("");
  };
  return (
    <div className="grid w-[min(440px,calc(100vw-104px))] gap-3 rounded-[var(--radius-card)] bg-pure-snow p-4 shadow-[var(--shadow-card)]">
      <ChatContainerRoot className="h-48" aria-label="Conversa" tabIndex={0}>
        <ChatContainerContent className="gap-3">
          {messages.map((message) => (
            <p key={message.id} className={message.mine ? "max-w-[85%] self-end rounded-[var(--radius-inner)] bg-soft-kraft px-3 py-2 text-body text-near-ink" : "max-w-[85%] text-body text-near-ink"}>{message.text}</p>
          ))}
        </ChatContainerContent>
      </ChatContainerRoot>
      <PromptInput value={text} onValueChange={setText} onSubmit={send}>
        <PromptInputTextarea aria-label="Mensagem" placeholder="Pergunte sobre os candidatos" />
        <PromptInputActions className="justify-end"><Button size="icon-sm" className="rounded-full" aria-label="Enviar" disabled={!text.trim()} onClick={send}><ArrowUp /></Button></PromptInputActions>
      </PromptInput>
    </div>
  );
}

export const Padrao: Story = {
  name: "Padrão",
  render: () => <Example />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Mensagem" }), "E em vendas?{Enter}");
    await expect(await canvas.findByText("E em vendas?")).toBeInTheDocument();
  },
};
