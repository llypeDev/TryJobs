import { describe, expect, it } from "vitest";

import { resolveApplicationConsentText } from "./consent";

const NOTICE = "By applying you agree that this company will process your application data to evaluate you for this role.";
const CHECKBOX = "I agree to the privacy policy and consent to the processing of my personal data.";

describe("resolveApplicationConsentText", () => {
  it("shows the minimal notice when the workspace has no legal pages", () => {
    expect(
      resolveApplicationConsentText({ legalConfigured: false, consentCheckboxText: "Old text", locale: "en" }),
    ).toBe(NOTICE);
    expect(
      resolveApplicationConsentText({ legalConfigured: null, consentCheckboxText: null, locale: "en" }),
    ).toBe(NOTICE);
  });

  it("uses the workspace checkbox text once legal pages exist", () => {
    expect(
      resolveApplicationConsentText({
        legalConfigured: true,
        consentCheckboxText: "  I accept Acme's terms.  ",
        locale: "pt-BR",
      }),
    ).toBe("I accept Acme's terms.");
  });

  it("falls back to the default checkbox text when legal pages exist but no text was set", () => {
    expect(
      resolveApplicationConsentText({ legalConfigured: true, consentCheckboxText: "   ", locale: "en" }),
    ).toBe(CHECKBOX);
  });

  it("records the text in the language the form was shown in, Portuguese when unknown", () => {
    const portuguese = resolveApplicationConsentText({
      legalConfigured: false,
      consentCheckboxText: null,
      locale: "pt-BR",
    });
    expect(portuguese).toContain("Ao se candidatar");
    expect(
      resolveApplicationConsentText({ legalConfigured: false, consentCheckboxText: null, locale: null }),
    ).toBe(portuguese);
  });
});
