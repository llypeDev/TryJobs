import { describe, expect, it } from "vitest";

import { indeedSignature, verifyIndeedSignature } from "./signature";

// The sample message, key and signature from Indeed's "Message signature generation" page.
const MESSAGE = "{'locale':'en_US','applicant':{'fullName':'John Doe','email':'john.doe@example.com'}}";
const KEY = "Y0ur api secret key not shared &$%@";
const SIGNATURE = "SGadPKocf3HD1LYXm3xGObB6hzk=";

describe("Indeed signature", () => {
  it("matches Indeed's documented example", () => {
    expect(indeedSignature(MESSAGE, KEY)).toBe(SIGNATURE);
    expect(indeedSignature(Buffer.from(MESSAGE, "utf8"), KEY)).toBe(SIGNATURE);
  });

  it("accepts only the signature of the body as sent", () => {
    expect(verifyIndeedSignature(MESSAGE, SIGNATURE, KEY)).toBe(true);
    expect(verifyIndeedSignature(MESSAGE, ` ${SIGNATURE}\n`, KEY)).toBe(true);
    expect(verifyIndeedSignature(`${MESSAGE} `, SIGNATURE, KEY)).toBe(false);
    expect(verifyIndeedSignature(MESSAGE, SIGNATURE, "another key")).toBe(false);
    expect(verifyIndeedSignature(MESSAGE, null, KEY)).toBe(false);
    expect(verifyIndeedSignature(MESSAGE, "", KEY)).toBe(false);
    expect(verifyIndeedSignature(MESSAGE, SIGNATURE, "")).toBe(false);
  });
});
