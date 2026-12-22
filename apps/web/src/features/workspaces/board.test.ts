import { describe, expect, it } from "vitest";

import { boardBrandingSchema } from "./board";

describe("boardBrandingSchema images", () => {
  it("keeps the career banner, the job page banner and the portal image apart", () => {
    const parsed = boardBrandingSchema.parse({
      heroImageUrl: "/uploads/workspaces/ws-1/images/a/banner.png",
      jobHeroImageUrl: "/uploads/workspaces/ws-1/images/b/job.png",
      portalHeroImageUrl: "https://cdn.example.com/portal.jpg",
    });
    expect(parsed.heroImageUrl).toBe("/uploads/workspaces/ws-1/images/a/banner.png");
    expect(parsed.jobHeroImageUrl).toBe("/uploads/workspaces/ws-1/images/b/job.png");
    expect(parsed.portalHeroImageUrl).toBe("https://cdn.example.com/portal.jpg");
  });

  it.each(["jobHeroImageUrl", "portalHeroImageUrl"] as const)("clears %s when it is empty or missing", (field) => {
    expect(boardBrandingSchema.parse({ [field]: "" })[field]).toBeNull();
    expect(boardBrandingSchema.parse({})[field]).toBeNull();
  });

  it.each(["jobHeroImageUrl", "portalHeroImageUrl"] as const)("refuses a %s that is not an upload or a web address", (field) => {
    expect(boardBrandingSchema.safeParse({ [field]: "javascript:alert(1)" }).success).toBe(false);
  });
});
