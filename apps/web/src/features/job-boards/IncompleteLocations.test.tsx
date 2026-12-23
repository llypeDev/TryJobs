import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

import en from "../../../messages/en.json";
import ptBR from "../../../messages/pt-BR.json";

import { IncompleteLocations } from "./IncompleteLocations";

const render = (locale: string, messages: object, jobs: Parameters<typeof IncompleteLocations>[0]["jobs"]) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={messages as typeof en} timeZone="UTC">
      <IncompleteLocations name="Indeed" jobs={jobs} />
    </NextIntlClientProvider>,
  );

describe("IncompleteLocations", () => {
  it("links each job and names the fields to fill in as the job form does", () => {
    const markup = render("en", en, [
      { id: "job-1", title: "Stock clerk", missing: ["state", "country"] },
      { id: "job-2", title: "Cashier", missing: ["city"] },
    ]);
    expect(markup).toContain("2 jobs with an incomplete location");
    expect(markup).toContain("Indeed gets these jobs but, by default, does not show a job for free");
    expect(markup).toContain('href="/dashboard/jobs/job-1/edit"');
    expect(markup).toContain("fill in: State or region and Country code for search");
    expect(markup).toContain("fill in: Location");
  });

  it("names the fields in the reader's language", () => {
    const markup = render("pt-BR", ptBR, [{ id: "job-1", title: "Estoquista", missing: ["state", "country"] }]);
    expect(markup).toContain("1 vaga com local incompleto");
    expect(markup).toContain("preencha: Estado ou região e Código do país para busca");
  });

  it("shows nothing when every location is complete", () => {
    expect(render("en", en, [])).toBe("");
  });
});
