import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";

import { defaultHiringComplianceSettings, type SelfIdRegion } from "@/features/compliance/config";
import { resolveSelfIdForm } from "@/features/compliance/self-id-form";

import en from "../../../messages/en.json";
import fr from "../../../messages/fr.json";
import ptBR from "../../../messages/pt-BR.json";
import { SelfIdentificationFields } from "./SelfIdentificationFields";

const catalogs = { en, fr, "pt-BR": ptBR };

function render(region: SelfIdRegion, locale: keyof typeof catalogs) {
  const form = resolveSelfIdForm({ ...defaultHiringComplianceSettings.selfIdentification, region }, locale)!;
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="UTC">
      <SelfIdentificationFields
        form={form}
        companyName="Empresa Modelo"
        errors={{}}
        onChange={() => {}}
        flat={false}
        cardClassName=""
        inputClassName=""
      />
    </NextIntlClientProvider>,
  );
}

const portuguese = (locale: keyof typeof catalogs) =>
  catalogs[locale].features.applications.applyForm.selfId.officialPortuguese;
const english = (locale: keyof typeof catalogs) =>
  catalogs[locale].features.applications.applyForm.selfId.officialEnglish;

describe("voluntary self-identification on the application form", () => {
  it("shows the Brazilian set to a Portuguese reader without a note about the language", () => {
    const html = render("br", "pt-BR");
    expect(html).toContain("A sua cor ou raça é:");
    expect(html).toContain("Prefiro não responder");
    expect(html).not.toContain(portuguese("pt-BR"));
    expect(html).not.toContain(english("pt-BR"));
  });

  it("tells a reader of another language which language the official wording is in", () => {
    expect(render("br", "en")).toContain(portuguese("en"));
    expect(render("us", "pt-BR")).toContain(english("pt-BR"));
    expect(render("us", "en")).not.toContain(english("en"));
  });

  it("says nothing about English when the Canadian set is shown in French", () => {
    expect(render("ca", "fr")).not.toContain(english("fr"));
  });
});
