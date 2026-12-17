import { describe, expect, it } from "vitest";

import { sniffImageFile, sniffImageType } from "./upload-content";

const text = (value: string) => new TextEncoder().encode(value);
const svg = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';

describe("sniffImageType", () => {
  it.each([
    ["plain", svg],
    ["byte order mark", `\ufeff${svg}`],
    ["XML prolog and comment", `<?xml version="1.0"?>\n<!-- Generator: x -->\n${svg}`],
    ["public doctype", `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "svg11.dtd">${svg}`],
    [
      "Illustrator doctype with entities",
      `<?xml version="1.0"?>\n<!DOCTYPE svg PUBLIC "x" "svg11.dtd" [\n<!ENTITY ns_svg "http://www.w3.org/2000/svg">\n<!ENTITY b "c">\n]>\n${svg}`,
    ],
  ])("recognizes an SVG with %s", (_name, source) => {
    expect(sniffImageType(text(source))).toBe("image/svg+xml");
  });

  it.each([
    ["HTML", "<html><script>alert(1)</script></html>"],
    ["HTML after a doctype", "<!DOCTYPE html><html></html>"],
    ["HTML after a doctype subset", "<!DOCTYPE html [<!ENTITY a 'b'>]><html></html>"],
    ["an SVG that is not the root", `<html>${svg}</html>`],
    ["text", "not an image"],
    ["nothing", ""],
  ])("rejects %s", (_name, source) => {
    expect(sniffImageType(text(source))).toBeNull();
  });
});

describe("sniffImageFile", () => {
  it("reads the type from the bytes, not from the name or declared type", async () => {
    const file = new File(["RIFF0000WEBPVP8 "], "logo.png", { type: "image/png" });
    expect(await sniffImageFile(file)).toBe("image/webp");
  });
});
