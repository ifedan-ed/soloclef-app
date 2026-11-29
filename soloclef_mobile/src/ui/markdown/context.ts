// What every part of one answer's drawing shares, through one context whose
// value stays the same object while the answer streams (so a finished block
// is never drawn again because the context changed): what a citation's or a
// link's tap does, the answer's `urlciteN` map, updated in place, its
// citations' numbers (1, 2, 3… as first cited), whether raw HTML shows (a note's preview) or is left out (an answer, as
// on the web), and whether its words can be selected with the phone's own
// long press (on, except where a long press means something else).
import { createContext, useContext } from "react";

import type { CitationNumbers, CitationToken, CitationUrlMap } from "../../lib/render/citations";

export type MarkdownActions = {
  /** A citation chip was tapped. */
  onCitation?: (token: CitationToken) => void;
  /** A link was tapped (http, https or mailto). */
  onLink?: (url: string) => void;
  /** A document's path was tapped (`/documents/…`, lib/render/docPaths.ts): open that document. Without it the path is a chip that does nothing. */
  onDocumentPath?: (path: string) => void;
  /** Raw HTML the renderer does not style shows as written (a note: nothing written is hidden); off, it is left out as react-markdown leaves it out on the web. */
  showHtml?: boolean;
};

export type MarkdownShared = MarkdownActions & {
  /** `urlciteN` → URL for this answer: while it streams one Map, updated in place (lib/render/blocks.ts). */
  urls: CitationUrlMap;
  /** Each citation's number in this answer (lib/render/citations.ts, numberCitations), by citationKey. */
  numbers: CitationNumbers;
  /**
   * Every block of words takes the system's selection (`selectable`): a long
   * press selects part of it with the handles (ui/ReadingText.tsx: a
   * UITextView on the iPhone), and Copy is the system's. Off where a long press is the
   * screen's own gesture (a report's hold to explain a paragraph).
   */
  selectable: boolean;
};

export const MarkdownContext = createContext<MarkdownShared>({ urls: new Map(), numbers: new Map(), selectable: true });

export const useMarkdown = () => useContext(MarkdownContext);

/**
 * What a tap on a document's path does, for every Markdown inside (an
 * answer, a note's preview): the screen that knows the workspace and the
 * notebook provides it (features/chat/ChatPane.tsx). Its value must stay the
 * same function while the screen is up (a new one draws every answer again).
 */
export const DocumentPathContext = createContext<((path: string) => void) | undefined>(undefined);
