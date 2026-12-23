import { describe, expect, it } from "vitest";

import { internalPath, safeRedirectPath } from "./safe-redirect";

describe("internalPath", () => {
  it("keeps a page of TryJobs, with its query string and hash", () => {
    expect(internalPath("/dashboard/tasks?owner=me#today")).toBe("/dashboard/tasks?owner=me#today");
    expect(internalPath(" /dashboard ")).toBe("/dashboard");
  });

  it.each(["https://evil.test", "//evil.test", "/\\evil.test", "/\n/evil.test", "javascript:alert(1)", "tasks", "", null, undefined])(
    "answers null for %j",
    (value) => {
      expect(internalPath(value)).toBeNull();
    },
  );
});

describe("safeRedirectPath", () => {
  it("keeps same-origin paths, including a query string", () => {
    expect(safeRedirectPath("/dashboard/jobs")).toBe("/dashboard/jobs");
    expect(safeRedirectPath("/oauth/authorize?client_id=a&state=b")).toBe(
      "/oauth/authorize?client_id=a&state=b",
    );
  });

  it.each([
    "https://evil.test",
    "//evil.test",
    "///evil.test",
    "/\\evil.test",
    "javascript:alert(1)",
    "/\t/evil.test",
    "dashboard",
    "",
    undefined,
    42,
  ])("rejects %j", (value) => {
    expect(safeRedirectPath(value)).toBe("/dashboard");
  });
});
