import { describe, expect, it } from "vitest";

import { asksForReview, type MemberChartNote } from "./coverage-shared";

const note = (values: Partial<MemberChartNote>): MemberChartNote => ({
  area: null,
  left: false,
  suggestedRole: null,
  ...values,
});

describe("asksForReview", () => {
  it("takes in whoever left, changed job title, or serves an area that is gone or was never set", () => {
    expect(asksForReview(note({ left: true }))).toBe(true);
    expect(asksForReview(note({ suggestedRole: "manager" }))).toBe(true);
    expect(asksForReview(note({ area: { served: 2, gone: 1, nowhere: false } }))).toBe(true);
    expect(asksForReview(note({ area: { served: 0, gone: 0, nowhere: true } }))).toBe(true);
  });

  it("leaves out whoever just serves an area", () => {
    expect(asksForReview(note({ area: { served: 2, gone: 0, nowhere: false } }))).toBe(false);
  });
});
