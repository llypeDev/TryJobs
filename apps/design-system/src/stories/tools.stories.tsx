import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor, within } from "storybook/test";

import { BrandColor } from "../tools/brand-color";
import { ContrastChecker } from "../tools/contrast-checker";
import { IconSearch } from "../tools/icon-search";
import { InstallList, InstallSetup } from "../tools/install";
import { MotionLab } from "../tools/motion-lab";

/** The tools live in the pages. These stories only test them, out of the menu. */
const meta = {
  title: "Testes/Ferramentas",
  tags: ["!dev", "!autodocs", "motion"],
  decorators: [(Story) => <div className="w-[min(900px,calc(100vw-104px))]"><Story /></div>],
} satisfies Meta;

export default meta;

export const Movimento: StoryObj = {
  render: () => <MotionLab />,
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText(/spring\.gentle/)).toBeInTheDocument();
    await expect(canvas.getByText(/^Dentro das regras|pede menos movimento/)).toBeInTheDocument();

    const damping = canvas.getByRole("slider", { name: "Amortecimento" });
    damping.focus();
    await userEvent.keyboard("{Home}");
    await expect(canvas.getByText(/stiffness: 260/)).toBeInTheDocument();

    await userEvent.click(canvas.getByRole("radio", { name: "Tempo e curva" }));
    await expect(canvas.getByText(/var\(--motion-base\) var\(--ease-out\)/)).toBeInTheDocument();
  },
};

export const Contraste: StoryObj = {
  // The sample shows the chosen pair as it is, even when nobody can read it.
  parameters: { a11y: { context: { exclude: ["[data-contrast-sample]"] } } },
  render: () => <ContrastChecker />,
  play: async ({ canvas, userEvent }) => {
    const light = within(canvas.getByRole("region", { name: "Tema claro" }));
    await expect(light.getByText("Texto (4,5): passa")).toBeInTheDocument();
    const text = canvas.getByRole("combobox", { name: "Cor do texto ou do ícone" });
    await userEvent.clear(text);
    await expect(canvas.getByText(/Use o nome de um token/)).toBeInTheDocument();
    await userEvent.type(text, "quiet-mist");
    await waitFor(() => expect(within(canvas.getByRole("region", { name: "Tema claro" })).getByText("Texto (4,5): não passa")).toBeInTheDocument());
  },
};

export const Marca: StoryObj = {
  render: () => <BrandColor />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Laranja" }));
    await expect(canvas.getByText(/--chartreuse-signal: #f97316;/)).toBeInTheDocument();
    const field = canvas.getByRole("textbox", { name: "Cor da marca" });
    await userEvent.clear(field);
    await userEvent.type(field, "azul");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    // The last good color stays.
    await expect(canvas.getByText(/--chartreuse-signal: #f97316;/)).toBeInTheDocument();
  },
};

export const Icones: StoryObj = {
  render: () => <IconSearch />,
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByRole("searchbox", { name: "Buscar ícone" });
    await userEvent.type(field, "lixeira");
    await waitFor(() => expect(canvas.getByText(/^1 ícone/)).toBeInTheDocument());
    await expect(canvas.getByText("Trash2")).toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, "dinossauro");
    await expect(await canvas.findByText("Nenhum ícone com esse sentido")).toBeInTheDocument();
    await userEvent.clear(field);
  },
};

export const Instalar: StoryObj = {
  render: () => <div className="grid gap-4"><InstallSetup /><InstallList /></div>,
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText(/"@tryjobs": "http.*\/r\/\{name\}\.json"/)).toBeInTheDocument();
    await userEvent.type(canvas.getByRole("searchbox", { name: "Buscar componente" }), "paginacao");
    await expect(canvas.getByText("npx shadcn@latest add @tryjobs/pagination")).toBeInTheDocument();
  },
};
