/**
 * Firefox 142 lacks Map.getOrInsertComputed. Both the viewer and its worker
 * need PDF.js's compatibility build, since they run in separate globals.
 */
export async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // Serve the matching worker over HTTP even when the bundler uses file: URLs.
  pdfjs.GlobalWorkerOptions.workerSrc = `/api/pdfjs/pdf.worker.min.mjs?legacy=${pdfjs.version}`;
  return pdfjs;
}
