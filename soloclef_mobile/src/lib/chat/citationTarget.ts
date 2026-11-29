// What a citation opens (plan §2.3 "Citations"): the cited chunk with its
// neighbours (GET /documents/by-chunk/{id}?chunk_window=N), and from there
// the original at the cited page with the cited text marked ("Open p. N").
// The rules are the web's (components/citation-panel/
// cited-original-target.ts, citation-panel.tsx); tests/web/
// web/chat.test.ts runs the web's file against this one.

/** The cited chunk is shown with this many chunks before and after it: 5 (the web's DEFAULT_CHUNK_WINDOW). docs/limits.md, "Chat". */
export const CITATION_CHUNK_WINDOW = 5;

/** The cited text handed to the PDF page to mark is cut at 2000 characters (`2000`): the web's matcher reads at most 400 words of it, and it travels in the page's address. docs/limits.md, "Chat". */
export const OPEN_HIGHLIGHT_MAX_CHARS = 2000;

export interface CitedChunk {
  id: number;
  content: string;
  page_start?: number | null;
  page_end?: number | null;
}

export interface CitedDocument {
  id: number;
  title: string;
  document_type?: string;
  document_metadata?: Record<string, unknown>;
  chunks: readonly CitedChunk[];
  total_chunks?: number;
  chunk_start_index?: number;
}

export type OpenOriginal = { documentId: number; title: string; initialPage: number | null; highlightText: string | null };

/** The original at the cited chunk's page, with the chunk's text to mark there. */
export function citedOriginalTarget(document: CitedDocument, chunkId: number): OpenOriginal {
  const cited = document.chunks.find((chunk) => chunk.id === chunkId);
  const page = cited?.page_start ?? null;
  return { documentId: document.id, title: document.title, initialPage: page, highlightText: page ? (cited?.content ?? null) : null };
}

/** The button's label: the page when it is known. */
export function openOriginalLabel(page: number | null | undefined): string {
  return page ? `Open p. ${page}` : "Open";
}

/** "Chunk #12 · p. 3–4": a chunk's line in the sheet. */
export function chunkLine(chunk: CitedChunk): string {
  const pages = chunk.page_start ? ` · p. ${chunk.page_start}${chunk.page_end && chunk.page_end !== chunk.page_start ? `–${chunk.page_end}` : ""}` : "";
  return `Chunk #${chunk.id}${pages}`;
}

/** A cited document that is a generated artifact opens its own viewer on the web; the id it opens. */
export function artifactIdOf(document: Pick<CitedDocument, "document_type" | "document_metadata">): number | null {
  const id = document.document_metadata?.artifact_id;
  return document.document_type === "ARTIFACT" && typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null;
}
