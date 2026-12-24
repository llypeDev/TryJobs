import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";

import { AvatarCropDialog } from "@/components/ui/AvatarCropDialog";
import { Button } from "@/components/ui/button";

const meta = {
  title: "Componentes/Janelas e menus/Recorte de foto",
  component: AvatarCropDialog,
  parameters: {
    docs: { description: { component: "Depois de escolher a foto, a pessoa ajusta posição e tamanho dentro do círculo. Devolve a imagem já recortada, pronta para enviar." } },
  },
  args: { open: false, onOpenChange: () => undefined, imageSrc: null, onCropComplete: () => undefined },
} satisfies Meta<typeof AvatarCropDialog>;

export default meta;

/** A drawing, not a photo: no real person belongs here. */
const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#e8edd8"/><circle cx="300" cy="230" r="100" fill="#8aa05a"/><path d="M110 600c0-140 85-220 190-220s190 80 190 220z" fill="#8aa05a"/></svg>')}`;

function Example() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>Ajustar foto</Button>
      <AvatarCropDialog open={open} onOpenChange={setOpen} imageSrc={picture} onCropComplete={() => setOpen(false)} />
    </>
  );
}

export const Padrao: StoryObj<typeof meta> = { name: "Padrão", render: () => <Example /> };
