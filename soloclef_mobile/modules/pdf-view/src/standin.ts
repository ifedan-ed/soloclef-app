// The browser build has no PDF engine: its stand-in (PdfView.web.tsx,
// PdfViewModule.web.ts) reads what the browser tests say the PDF holds,
// globalThis.__soloclefPdf = { pageCount, text: { [page]: "…" } }, for any
// file. Without it, a one-page document that says why it can't be shown.

export type StandinDocument = { pageCount: number; text?: Record<number, string> };

/** The stand-in lays a page's text out in lines of this many characters. */
export const STANDIN_LINE_CHARS = 80;

export function standinDocument(source: string): StandinDocument | null {
  if (!source) return null;
  const given = (globalThis as { __soloclefPdf?: StandinDocument }).__soloclefPdf;
  return given && given.pageCount > 0 ? given : { pageCount: 1 };
}
