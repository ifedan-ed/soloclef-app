// Where a cited chunk's text sits on a PDF page (plan §2.3 "Citations",
// §3.5 "PDF"): the web's own rule (features/file-viewers/
// pdf-cited-text.ts, copied: textWords, pageToOpen, findTextOnPage), run on
// the page's text as the phone's PDF module reads it, then turned into a
// range of characters for the module to box (modules/pdf-view: PDFKit's
// selection on an iPhone, PdfRenderer's search on Android 15 and later).
// tests/web/pdf-cited-text.test.ts runs the web's file against this
// one. One algorithm on both platforms and the web: the chunk is Markdown
// cut from the parser's output and the page is the PDF's text layer, so they
// are compared as runs of lower-case words, ignoring punctuation.

/** A run of text the page draws in one go: here, one word. */
export interface PageTextItem {
  str: string;
}

/** Inclusive range of item indexes the chunk's text covers on the page. */
export interface ItemRange {
  first: number;
  last: number;
}

/** A rectangle as percentages of the page box (top-left origin), so it follows every zoom level. */
export interface PercentRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const WORD = /[\p{L}\p{N}]+/gu;
// Words in a row that must match before a position counts as the chunk's start.
const ANCHOR_WORDS = 4;
// How far into the chunk to look for an anchor (a chunk may open with a
// heading the text layer lays out elsewhere).
const MAX_ANCHOR_OFFSET = 40;
// Chunk words compared at most; enough to cover a chunk on one page.
const MAX_CHUNK_WORDS = 400;
// Words skipped on either side to get back in step (a hyphenated word, a
// table cell read in another order) before the match is taken to have ended.
const MAX_RESYNC_SKIP = 3;
const MAX_RESYNCS = 12;

export function textWords(text: string): string[] {
  return (text.match(WORD) ?? []).map((word) => word.toLowerCase());
}

/** 1-based page to open at, or null when there is none or it is out of range. */
export function pageToOpen(initialPage: number | null | undefined, numPages: number): number | null {
  if (!initialPage || !Number.isInteger(initialPage)) return null;
  if (initialPage < 1 || initialPage > numPages) return null;
  return initialPage;
}

/** The items on a page that carry the start of `chunkText`, or null if it is not there. */
export function findTextOnPage(items: readonly PageTextItem[], chunkText: string): ItemRange | null {
  const pageWords: string[] = [];
  const itemOfWord: number[] = [];
  items.forEach((item, index) => {
    for (const word of textWords(item.str)) {
      pageWords.push(word);
      itemOfWord.push(index);
    }
  });
  const chunkWords = textWords(chunkText).slice(0, MAX_CHUNK_WORDS);
  if (!pageWords.length || !chunkWords.length) return null;

  const anchor = Math.min(ANCHOR_WORDS, chunkWords.length);
  const lastOffset = Math.min(MAX_ANCHOR_OFFSET, chunkWords.length - anchor);
  for (let offset = 0; offset <= lastOffset; offset++) {
    for (let start = 0; start + anchor <= pageWords.length; start++) {
      if (!matchesAt(pageWords, start, chunkWords, offset, anchor)) continue;
      const end = extendMatch(pageWords, start + anchor, chunkWords, offset + anchor);
      return { first: itemOfWord[start], last: itemOfWord[end] };
    }
  }
  return null;
}

function matchesAt(page: readonly string[], pageAt: number, chunk: readonly string[], chunkAt: number, length: number): boolean {
  for (let i = 0; i < length; i++) {
    if (page[pageAt + i] !== chunk[chunkAt + i]) return false;
  }
  return true;
}

/** Index of the last page word still in step with the chunk. */
function extendMatch(page: readonly string[], pageAt: number, chunk: readonly string[], chunkAt: number): number {
  let p = pageAt;
  let c = chunkAt;
  let lastMatched = pageAt - 1;
  let resyncs = 0;
  while (p < page.length && c < chunk.length) {
    if (page[p] === chunk[c]) {
      lastMatched = p;
      p++;
      c++;
      continue;
    }
    const step = resync(page, p, chunk, c);
    if (!step || ++resyncs > MAX_RESYNCS) break;
    p += step[0];
    c += step[1];
  }
  return lastMatched;
}

/** Words to skip on the page and in the chunk to match again, or null. */
function resync(page: readonly string[], p: number, chunk: readonly string[], c: number): [number, number] | null {
  for (let total = 1; total <= MAX_RESYNC_SKIP * 2; total++) {
    for (let skipPage = 0; skipPage <= Math.min(total, MAX_RESYNC_SKIP); skipPage++) {
      const skipChunk = total - skipPage;
      if (skipChunk > MAX_RESYNC_SKIP) continue;
      // Two words in step, so a common word ("the") does not fake a resync.
      if (page[p + skipPage] !== undefined && page[p + skipPage] === chunk[c + skipChunk] && page[p + skipPage + 1] === chunk[c + skipChunk + 1]) {
        return [skipPage, skipChunk];
      }
    }
  }
  return null;
}

// ------------------------------------------------------------ the app's part

/** A page's words with where each sits in the page's text (UTF-16 offsets, as JavaScript, NSString and Java count). */
export function pageWordItems(pageText: string): (PageTextItem & { start: number; end: number })[] {
  const out: (PageTextItem & { start: number; end: number })[] = [];
  for (const m of pageText.matchAll(WORD)) {
    const start = m.index ?? 0;
    out.push({ str: m[0], start, end: start + m[0].length });
  }
  return out;
}

/**
 * The characters of the page's text that carry the cited chunk: from the
 * first matched word's start to the last one's end, or null when the chunk
 * is not on this page.
 */
export function citedCharacters(pageText: string, chunkText: string): { start: number; end: number } | null {
  const words = pageWordItems(pageText);
  const range = findTextOnPage(words, chunkText);
  if (!range) return null;
  return { start: words[range.first].start, end: words[range.last].end };
}

/** Boxes on one line (the same top and height, within half a line) side by side become one, so a line is marked once. */
export function mergeLineRects(rects: readonly PercentRect[]): PercentRect[] {
  const sorted = [...rects].filter((r) => r.width > 0 && r.height > 0).sort((a, b) => a.top - b.top || a.left - b.left);
  const out: PercentRect[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    const sameLine = last && Math.abs(last.top - r.top) < Math.min(last.height, r.height) / 2 && Math.abs(last.height - r.height) < Math.max(last.height, r.height) / 2;
    if (sameLine && r.left <= last.left + last.width + last.height) {
      const right = Math.max(last.left + last.width, r.left + r.width);
      const top = Math.min(last.top, r.top);
      const bottom = Math.max(last.top + last.height, r.top + r.height);
      out[out.length - 1] = { left: Math.min(last.left, r.left), top, width: right - Math.min(last.left, r.left), height: bottom - top };
    } else {
      out.push({ ...r });
    }
  }
  return out;
}
