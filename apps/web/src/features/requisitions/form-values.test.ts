import { describe, expect, it } from "vitest";

import { jobTemplateSeed } from "@/features/job-templates/content";

import {
  EMPTY_REQUISITION_FORM,
  fillFromTemplate,
  requisitionTemplateFields,
  type RequisitionFormValues,
} from "./form-values";

const fieldsOf = (title: string, content: Record<string, unknown> = {}, department: string | null = null) =>
  requisitionTemplateFields(jobTemplateSeed({ title, department, content }));

const cashier = fieldsOf(
  "Cashier",
  {
    employmentType: "part_time",
    workplaceType: "onsite",
    location: "Springfield",
    jobLocationRegion: "IL",
    salaryMin: 1800,
    salaryMax: 2100,
    currency: "USD",
    salaryPeriod: "monthly",
  },
  "Stores",
);
/** Knows the role and the contract, and nothing else. */
const analyst = fieldsOf("Analyst", { employmentType: "full_time", workplaceType: "hybrid" });

const form = (values: Partial<RequisitionFormValues> = {}): RequisitionFormValues => ({
  ...EMPTY_REQUISITION_FORM,
  ...values,
});

describe("a job template in the requisition form", () => {
  it("reads what the form asks for", () => {
    expect(cashier).toEqual({
      title: "Cashier",
      department: "Stores",
      location: "Springfield",
      region: "IL",
      employmentType: "part_time",
      workplaceType: "onsite",
      salaryMin: "1800",
      salaryMax: "2100",
      currency: "USD",
      salaryPeriod: "monthly",
    });
  });

  it("leaves out a currency and a period without an amount", () => {
    expect(fieldsOf("Analyst", { currency: "USD", salaryPeriod: "monthly" })).toMatchObject({
      salaryMin: "",
      salaryMax: "",
      currency: "",
      salaryPeriod: "",
    });
  });

  it("fills in the role and never what belongs to one opening", () => {
    const opening = form({
      openings: "3",
      targetStartDate: "2027-02-01",
      reason: "replacement",
      justification: "Two people left.",
      hiringManagerId: "manager",
      orgUnit: { id: "unit", name: "Store 12", externalId: "12", trail: [] },
    });
    expect(fillFromTemplate(opening, cashier, null)).toEqual({ ...opening, ...cashier });
  });

  it("keeps what was typed where the template says nothing", () => {
    const typed = form({ title: "analyst", department: "Finance", salaryMax: "5000", currency: "USD" });
    expect(fillFromTemplate(typed, analyst, null)).toEqual({
      ...typed,
      title: "Analyst",
      workplaceType: "hybrid",
    });
  });

  it("keeps a place already typed, whole", () => {
    const filled = fillFromTemplate(form({ location: "Shelbyville" }), cashier, null);
    expect(filled).toMatchObject({ location: "Shelbyville", region: "" });
  });

  it("never mixes two pays", () => {
    const hourly = fieldsOf("Tutor", { salaryMin: 20, currency: "EUR", salaryPeriod: "hourly" });
    expect(fillFromTemplate(form({ salaryMax: "3000", currency: "USD" }), hourly, null)).toMatchObject({
      salaryMin: "20",
      salaryMax: "",
      currency: "EUR",
      salaryPeriod: "hourly",
    });
  });

  it("takes the previous template's answers away with it", () => {
    const first = fillFromTemplate(form({ openings: "2" }), cashier, null);
    expect(fillFromTemplate(first, analyst, cashier)).toEqual(
      form({ openings: "2", title: "Analyst", workplaceType: "hybrid" }),
    );
    expect(fillFromTemplate(first, null, cashier)).toEqual(form({ openings: "2" }));
  });

  it("keeps what was changed after choosing", () => {
    const changed = {
      ...fillFromTemplate(form(), cashier, null),
      title: "Night cashier",
      location: "Shelbyville",
      salaryMax: "2500",
    };
    expect(fillFromTemplate(changed, null, cashier)).toEqual(
      form({
        title: "Night cashier",
        location: "Shelbyville",
        region: "IL",
        salaryMin: "1800",
        salaryMax: "2500",
        currency: "USD",
        salaryPeriod: "monthly",
      }),
    );
  });
});
