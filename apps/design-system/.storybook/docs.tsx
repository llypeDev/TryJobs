import {
  Controls,
  Description,
  DocsContainer,
  Primary,
  Stories,
  Title,
  Unstyled,
  useOf,
  type DocsContainerProps,
} from "@storybook/addon-docs/blocks";
import type { PropsWithChildren } from "react";

import { useSiteTheme } from "./site-theme";
import { darkTheme, lightTheme } from "./theme";

/** Documentation pages follow the same theme switch as the stories. */
export function ThemedDocsContainer({ children, ...props }: PropsWithChildren<DocsContainerProps>) {
  return (
    <DocsContainer {...props} theme={useSiteTheme() === "dark" ? darkTheme : lightTheme}>
      {children}
    </DocsContainer>
  );
}

/** Every component page: what it is, one live example, its properties, the rest. */
export function ComponentPage() {
  const page = useOf("meta");
  const isNew = page.type === "meta" && page.preparedMeta.tags.includes("nova");
  return (
    <>
      <Title />
      <Description />
      {isNew ? (
        <Unstyled>
          <p className="mb-6 font-sans text-small text-soft-ink">
            <span className="mr-2 inline-block rounded-full bg-sage-wash px-2.5 py-1 text-caption font-medium text-sage-ink">Peça nova</span>
            Segue as regras do TryJobs, mas ainda não aparece em nenhuma tela dele.
          </p>
        </Unstyled>
      ) : null}
      <Primary />
      <Controls />
      <Stories title="Mais exemplos" includePrimary={false} />
    </>
  );
}
