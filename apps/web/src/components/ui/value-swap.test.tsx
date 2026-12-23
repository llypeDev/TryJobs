import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StatTile } from "./stat-tile";
import { ValueSwap } from "./value-swap";

function text(node: ReactNode, locale: string) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  ).replace(/<[^>]+>/g, "");
}

describe("ValueSwap", () => {
  it("writes a number the way the reader's language does", () => {
    expect(text(<ValueSwap value={1234} />, "pt-BR")).toBe("1.234");
    expect(text(<ValueSwap value={1234567} />, "pt-BR")).toBe("1.234.567");
    expect(text(<ValueSwap value={1234} />, "en")).toBe("1,234");
    expect(text(<ValueSwap value={0} />, "pt-BR")).toBe("0");
  });

  it("does the same inside a stat tile", () => {
    expect(text(<StatTile label="Candidaturas" value={1234} />, "pt-BR")).toBe("Candidaturas1.234");
  });

  it("leaves text and elements as they are", () => {
    expect(text(<ValueSwap value="2/3" />, "pt-BR")).toBe("2/3");
    expect(text(<ValueSwap value="85%" />, "pt-BR")).toBe("85%");
    expect(text(<ValueSwap value={<b>12</b>} />, "pt-BR")).toBe("12");
  });
});
