import { describe, expect, it } from "vitest";

import { boardBrandingSchema } from "./board";

describe("boardBrandingSchema images", () => {
  it("keeps the career banner and the portal image apart", () => {
    const parsed = boardBrandingSchema.parse({
      heroImageUrl: "/uploads/workspaces/ws-1/images/a/banner.png",
      portalHeroImageUrl: "https://cdn.example.com/portal.jpg",
    });
    expect(parsed.heroImageUrl).toBe("/uploads/workspaces/ws-1/images/a/banner.png");
    expect(parsed.portalHeroImageUrl).toBe("https://cdn.example.com/portal.jpg");
  });

  it("clears the portal image when it is empty or missing", () => {
    expect(boardBrandingSchema.parse({ portalHeroImageUrl: "" }).portalHeroImageUrl).toBeNull();
    expect(boardBrandingSchema.parse({}).portalHeroImageUrl).toBeNull();
  });

  it("refuses a portal image that is not an upload or a web address", () => {
    expect(boardBrandingSchema.safeParse({ portalHeroImageUrl: "javascript:alert(1)" }).success).toBe(false);
  });
});
