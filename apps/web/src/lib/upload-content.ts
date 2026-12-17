/**
 * Content checks for uploaded images. The storage key's extension is
 * attacker-chosen (public presign endpoints accept any filename) and is often
 * wrong in good faith too (a WebP saved as `logo.png`, a `.jfif` photo), so the
 * type always comes from the bytes. Shared by `/uploads/*` and the browser
 * upload controls: keep it free of Node-only APIs.
 */

export type ServedImageType =
  | "image/png"
  | "image/jpeg"
  | "image/gif"
  | "image/webp"
  | "image/svg+xml";

export const EXTENSION_CONTENT_TYPES: Record<string, string> = {
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

/** Enough for every signature below and for the preamble of an SVG. */
const SNIFF_BYTES = 4096;

/** Detect an allowed image type from magic bytes, or null. */
export function sniffImageType(buffer: Uint8Array): ServedImageType | null {
  const b = buffer;
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) {
    return "image/png";
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    b.length >= 6 &&
    b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 &&
    (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61
  ) {
    return "image/gif";
  }
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) {
    return "image/webp";
  }
  // SVG is text: the first element (after BOM, whitespace, an XML prolog,
  // comments or a doctype) must be <svg. Illustrator exports declare entities
  // inside the doctype, so its [...] subset is skipped as a whole.
  // TextDecoder drops a leading BOM.
  const head = new TextDecoder().decode(b.subarray(0, SNIFF_BYTES));
  const stripped = head
    .replace(/^\s+/, "")
    .replace(/^(?:<\?xml[^>]*\?>\s*|<!--[\s\S]*?-->\s*|<!DOCTYPE[^>[]*(?:\[[^\]]*\]\s*)?>\s*)+/i, "");
  if (/^<svg[\s>]/i.test(stripped)) return "image/svg+xml";
  return null;
}

/** `sniffImageType` for a file picked in the browser. */
export async function sniffImageFile(file: Blob): Promise<ServedImageType | null> {
  return sniffImageType(new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer()));
}

/** True when `contentType` is one of the types the route serves inline as an image. */
export function isImageContentType(contentType: string): boolean {
  return contentType.startsWith("image/");
}
