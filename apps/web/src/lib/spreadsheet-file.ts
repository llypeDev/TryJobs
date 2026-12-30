import { decodeCsvFile, detectCsvDelimiter, parseCsv } from "./csv";
import { isXlsxFile, readXlsxFirstSheet } from "./xlsx";

/**
 * The rows of a spreadsheet someone picked: the first sheet of an .xlsx, or a
 * CSV with whatever encoding and separator it was saved with. Throws
 * `XlsxReadError` for an .xlsx that cannot be read.
 */
export async function readSpreadsheet(file: File): Promise<string[][]> {
  const data = await file.arrayBuffer();
  if (isXlsxFile(file)) return readXlsxFirstSheet(data);
  const text = decodeCsvFile(data);
  return parseCsv(text, detectCsvDelimiter(text));
}
