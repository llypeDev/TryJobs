import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Indeed signs every application: `X-Indeed-Signature` is the Base64 of the
 * HMAC-SHA1 of the request body exactly as sent, keyed with the Indeed Apply
 * API secret (docs.indeed.com/indeed-apply/message-signature-generation).
 */
export function indeedSignature(rawBody: string | Buffer, secret: string): string {
  return createHmac("sha1", secret).update(rawBody).digest("base64");
}

export function verifyIndeedSignature(rawBody: string | Buffer, header: string | null, secret: string): boolean {
  if (!header || !secret) return false;
  const expected = Buffer.from(indeedSignature(rawBody, secret));
  const given = Buffer.from(header.trim());
  return given.length === expected.length && timingSafeEqual(given, expected);
}
