// Where the cited passage goes on its page (plan §2.3 "Open p. N", §3.5
// "PDF"; docs/pdf.md): the page's text from the PDF module, the web's own
// matching rule (lib/pdf/citedText.ts), and the module's boxes for the
// characters matched, one per line. What it finds is what the PDF page marks
// and says.
import type { PageHighlight, PercentRect } from "../../../modules/pdf-view";
import { citedCharacters, mergeLineRects, pageToOpen } from "../../lib/pdf/citedText";

export type PdfReads = {
  pageText(source: string, page: number): Promise<string | null>;
  rangeBoxes(source: string, page: number, start: number, end: number): Promise<PercentRect[] | null>;
};

/** What the page can say about the passage: marked, not found on the page, or this phone can't read its text. */
export type CitedMark = { state: "marked"; page: number; highlights: PageHighlight[] } | { state: "not-found"; page: number } | { state: "unsupported"; page: number } | { state: "none" };

/** The cited passage on `page`, or why it isn't marked. Never throws: the page itself is shown either way (the web's "a nicety"). */
export async function findCitedMark(reads: PdfReads, source: string, page: number | null | undefined, pageCount: number, text: string | null | undefined): Promise<CitedMark> {
  const target = pageToOpen(page ?? null, pageCount);
  if (!target || !text?.trim()) return { state: "none" };
  try {
    const pageText = await reads.pageText(source, target);
    if (pageText === null) return { state: "unsupported", page: target };
    const range = citedCharacters(pageText, text);
    if (!range) return { state: "not-found", page: target };
    const boxes = await reads.rangeBoxes(source, target, range.start, range.end);
    if (boxes === null) return { state: "unsupported", page: target };
    const rects = mergeLineRects(boxes);
    return rects.length ? { state: "marked", page: target, highlights: [{ page: target, rects }] } : { state: "not-found", page: target };
  } catch {
    return { state: "not-found", page: target };
  }
}

/** The line under the PDF, and what a screen reader hears once. */
export function citedMarkWords(mark: CitedMark): string | null {
  switch (mark.state) {
    case "marked":
      return `The cited passage is marked on page ${mark.page}.`;
    case "not-found":
      return `Opened at page ${mark.page}, where the cited passage starts. It couldn't be marked on the page.`;
    case "unsupported":
      return `Opened at page ${mark.page}, where the cited passage starts. This phone can't mark it (Android 15 or later can).`;
    default:
      return null;
  }
}
