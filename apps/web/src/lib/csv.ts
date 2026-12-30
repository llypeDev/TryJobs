/**
 * Minimal RFC 4180 CSV parser , handles quoted fields, embedded commas and
 * newlines, escaped quotes (""), and CRLF/LF line endings. No dependency.
 */
export function parseCsv(text: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

/** Bytes → text, detecting UTF-16 (with or without BOM), UTF-8 and Windows-1252. */
export function decodeCsvFile(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder("utf-8").decode(bytes.subarray(3));
  // No BOM: ASCII text in UTF-16 has a zero in every other byte.
  const sample = bytes.subarray(0, Math.min(bytes.length, 400));
  let evenZeros = 0;
  let oddZeros = 0;
  for (let index = 0; index < sample.length; index += 1) {
    if (sample[index] !== 0) continue;
    if (index % 2 === 0) evenZeros += 1;
    else oddZeros += 1;
  }
  const half = sample.length / 2;
  if (half > 0 && oddZeros > half * 0.3 && evenZeros < oddZeros / 4) return new TextDecoder("utf-16le").decode(bytes);
  if (half > 0 && evenZeros > half * 0.3 && oddZeros < evenZeros / 4) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export type CsvDelimiter = "," | ";" | "\t";

/** The separator a file was saved with, by its first line: a comma unless another is used more. */
export function detectCsvDelimiter(text: string): CsvDelimiter {
  const headerLine = text.split(/\r?\n/, 1)[0] ?? "";
  const candidates: CsvDelimiter[] = [",", ";", "\t"];
  return candidates.reduce((best, delimiter) =>
    countOutsideQuotes(headerLine, delimiter) > countOutsideQuotes(headerLine, best)
      ? delimiter
      : best,
  );
}

function countOutsideQuotes(value: string, target: string): number {
  let count = 0;
  let quoted = false;
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === '"') {
      if (quoted && value[index + 1] === '"') index += 1;
      else quoted = !quoted;
    } else if (!quoted && value[index] === target) {
      count += 1;
    }
  }
  return count;
}

/** The separator spreadsheet programs open in columns: a semicolon where numbers take a decimal comma. */
export function spreadsheetDelimiter(locale: string): "," | ";" {
  const decimal = new Intl.NumberFormat(locale)
    .formatToParts(1.5)
    .find((part) => part.type === "decimal")?.value;
  return decimal === "," ? ";" : ",";
}

/**
 * Serializes rows to RFC 4180 CSV , quotes fields containing the delimiter,
 * quotes, or newlines, doubling embedded quotes. Uses CRLF line endings for
 * Excel compatibility. Pairs with parseCsv.
 */
export function toCsv(rows: string[][], delimiter: CsvDelimiter = ","): string {
  return rows
    .map((row) => row.map((value) => escapeCsvField(value, delimiter)).join(delimiter))
    .join("\r\n");
}

/**
 * CSV variant safe for spreadsheet applications. A leading formula operator
 * can turn an exported candidate name, email or note into executable content
 * when opened in Excel/Sheets. Prefixing an apostrophe preserves the visible
 * value while preventing formula evaluation.
 */
export function toSafeCsv(rows: string[][], delimiter: CsvDelimiter = ","): string {
  return toCsv(
    rows.map((row) => row.map(neutralizeSpreadsheetFormula)),
    delimiter,
  );
}

/**
 * A cell that a spreadsheet may read as a formula: a leading `=`, `+`, `-` or `@`,
 * optionally after spaces, or a leading tab, carriage return or line feed.
 */
const FORMULA_START_RE = /^(?: *[=+\-@\t\r\n]|[\t\r\n])/;

/**
 * Prefixes a formula-capable cell with an apostrophe so spreadsheet applications
 * show the value as text. Shared by every CSV export.
 */
export function neutralizeSpreadsheetFormula(value: string): string {
  return FORMULA_START_RE.test(value) ? `'${value}` : value;
}

function escapeCsvField(value: string, delimiter: CsvDelimiter): string {
  if (value.includes(delimiter) || /["\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
