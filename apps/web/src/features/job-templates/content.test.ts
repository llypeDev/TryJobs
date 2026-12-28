import { describe, expect, it } from "vitest";

import { jobToFormValues } from "@/features/jobs/form-values";

import { jobTemplateContent, jobTemplateSeed } from "./content";

describe("template content", () => {
  it("survives being stored and read back", () => {
    const seed = jobTemplateSeed({
      title: "Cashier",
      department: "Stores",
      content: {
        location: "Springfield",
        employmentType: "part_time",
        workplaceType: "hybrid",
        education: "High school",
        keywords: ["till", "till", " service "],
        description: "<p>Intro</p>",
        contentSections: [{ id: "a", title: "What you do", body: "<p>Sell</p>" }],
        salaryMin: 1000,
        salaryMax: 2000,
        currency: "BRL",
        salaryPeriod: "monthly",
        applicationConfig: { questions: [{ id: "q1", label: "Why us?", type: "textarea", required: true }] },
      },
    });
    const stored = JSON.parse(JSON.stringify(jobTemplateContent(jobToFormValues(seed), { shift: "night" })));
    const again = jobTemplateSeed({ title: "Cashier", department: "Stores", content: stored });
    expect(again).toEqual({ ...seed, customFields: { shift: "night" } });
    expect(again).toMatchObject({
      employmentType: "part_time",
      keywords: ["till", "service"],
      salaryMax: 2000,
      applicationConfig: { questions: [{ label: "Why us?" }] },
    });
  });

  it("leaves out what belongs to one opening", () => {
    const seed = jobTemplateSeed({ title: "Cashier", department: "Stores", content: {} });
    const content = jobTemplateContent({ ...jobToFormValues(seed), slug: "cashier-1", openings: 4 });
    for (const field of ["title", "slug", "department", "openings", "validThrough", "boardConfig"]) {
      expect(content).not.toHaveProperty(field);
    }
    expect(seed).toMatchObject({ slug: "", openings: 1, validThrough: null });
  });

  it("falls back field by field, never losing the rest", () => {
    const seed = jobTemplateSeed({
      title: "Cashier",
      department: null,
      content: { employmentType: "gig", salaryMin: "a lot", description: "<p>Kept</p>", keywords: "till" },
    });
    expect(seed).toMatchObject({ employmentType: "full_time", salaryMin: null, description: "<p>Kept</p>" });
    expect(jobTemplateSeed({ title: "X", department: null, content: null as never }).description).toBe("");
  });
});
