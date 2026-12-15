import { describe, expect, it } from "vitest";

import {
  TRYJOBS_PRODUCT_KNOWLEDGE,
  getTryJobsCoreProductContext,
  searchTryJobsProductKnowledge,
} from "./tryjobs-product-knowledge";

describe("TryJobs product knowledge", () => {
  it("retrieves stable product rules without workspace data", () => {
    const results = searchTryJobsProductKnowledge("publicar puesto LinkedIn");
    expect(results[0]?.id).toBe("job-publication-and-sharing");
    expect(results[0]?.content).toContain("native LinkedIn Job");
  });

  it("keeps entries versioned and bounded", () => {
    expect(TRYJOBS_PRODUCT_KNOWLEDGE.length).toBeGreaterThanOrEqual(15);
    for (const entry of TRYJOBS_PRODUCT_KNOWLEDGE) {
      expect(entry.version).toMatch(/^\d+\.\d+$/);
      expect(entry.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.content.length).toBeLessThan(1200);
    }
  });

  it("provides always-on identity and hard boundaries", () => {
    const context = getTryJobsCoreProductContext();
    expect(context).toContain(
      "proprietary, self-hostable applicant tracking system",
    );
    expect(context).toContain("not a generic recruiting chatbot");
    expect(context).toContain(
      "does not have a native LinkedIn Jobs publishing",
    );
  });
});
