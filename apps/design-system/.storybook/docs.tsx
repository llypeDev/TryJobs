import {
  Controls,
  Description,
  DocsContainer,
  Primary,
  Stories,
  Title,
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
  return (
    <>
      <Title />
      <Description />
      <Primary />
      <Controls />
      <Stories title="Mais exemplos" includePrimary={false} />
    </>
  );
}
