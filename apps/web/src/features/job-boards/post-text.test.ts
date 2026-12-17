import { describe, expect, it } from "vitest";

import { htmlToPostText } from "./post-text";

describe("htmlToPostText", () => {
  it("keeps paragraphs and turns lists into dashes", () => {
    expect(htmlToPostText("<p>Plan &amp; stock.</p><h2>You bring</h2><ul><li>Excel</li><li>Care</li></ul><p>Apply<br>today</p>")).toBe(
      "Plan & stock.\n\nYou bring\n\n- Excel\n- Care\n\nApply\ntoday",
    );
  });

  it("drops scripts and never leaves markup behind", () => {
    expect(htmlToPostText('<p>Hi</p><script>alert(1)</script><img src="x" onerror="y">')).toBe("Hi");
  });
});
