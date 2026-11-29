// The browser build's stand-in for the module's reads: the browser tests
// give each page's text (globalThis.__soloclefPdf, e2e/), and the boxes of a
// range are laid out as if the page were set in lines of
// STANDIN_LINE_CHARS characters: enough to test what the app does with them.
import type { PercentRect, PdfViewModuleType } from "./PdfView.types";
import { standinDocument, STANDIN_LINE_CHARS } from "./standin";

const LINE_HEIGHT = 2.4;
const CHAR_WIDTH = 88 / STANDIN_LINE_CHARS;
const MARGIN = 6;

const PdfViewModule: PdfViewModuleType = {
  async pageText(source, page) {
    const doc = standinDocument(source);
    if (!doc || page < 1 || page > doc.pageCount) return null;
    return doc.text?.[page] ?? "";
  },
  async rangeBoxes(source, page, start, end) {
    const text = await PdfViewModule.pageText(source, page);
    if (text === null) return null;
    if (start < 0 || end <= start || end > text.length) return [];
    const rects: PercentRect[] = [];
    for (let line = Math.floor(start / STANDIN_LINE_CHARS); line * STANDIN_LINE_CHARS < end; line += 1) {
      const from = Math.max(start, line * STANDIN_LINE_CHARS) - line * STANDIN_LINE_CHARS;
      const to = Math.min(end, (line + 1) * STANDIN_LINE_CHARS) - line * STANDIN_LINE_CHARS;
      rects.push({ left: MARGIN + from * CHAR_WIDTH, top: MARGIN + line * LINE_HEIGHT, width: (to - from) * CHAR_WIDTH, height: LINE_HEIGHT });
    }
    return rects;
  },
};

export default PdfViewModule;
