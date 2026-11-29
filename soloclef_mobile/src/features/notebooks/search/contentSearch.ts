// The Search page's rules, the web's own (the website's features/notebooks/
// lib/content-search.ts, which tests/content-search-web.test.ts runs
// against this file): titles filter at once; "Found inside notebooks" asks
// the server once typing pauses; a snippet is cut into plain and highlighted
// runs; a passage opens its notebook on the source's guide or the note.
import type { SearchPassage } from "../../../lib/api/models";

/** Characters typed before the search looks inside notebooks: 2. docs/limits.md, "Mirrored from the server". */
export const CONTENT_SEARCH_MIN_CHARS = 2;
/** Quiet time after the last keystroke before that search is sent: 300 ms. docs/limits.md, "Mirrored from the server". */
export const CONTENT_SEARCH_DEBOUNCE_MS = 300;
/** The server reads at most this many characters of a query: 200. docs/limits.md, "Mirrored from the server". */
export const CONTENT_SEARCH_MAX_CHARS = 200;
/** The server answers with at most this many notebooks (3 passages each, 20 in all): 8. docs/limits.md, "Mirrored from the server". */
export const CONTENT_SEARCH_NOTEBOOKS = 8;

/** The query worth sending, or "" while it is too short to search. */
export function contentSearchQuery(raw: string): string {
  const query = raw.trim().replace(/\s+/g, " ");
  return query.length >= CONTENT_SEARCH_MIN_CHARS ? query : "";
}

/** A run of the snippet; `start` is its offset (a stable key). */
export type SnippetPart = { text: string; hit: boolean; start: number };

/** `snippet` cut into plain and highlighted runs. Ranges come from the server; overlapping, unordered or out-of-bounds ones are tolerated. */
export function snippetParts(snippet: string, ranges: readonly (readonly [number, number])[]): SnippetPart[] {
  const clean = ranges
    .map(([start, end]) => [Math.max(0, start), Math.min(snippet.length, end)] as const)
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0]);
  const parts: SnippetPart[] = [];
  let cursor = 0;
  for (const [start, end] of clean) {
    if (end <= cursor) continue;
    const from = Math.max(start, cursor);
    if (from > cursor) parts.push({ text: snippet.slice(cursor, from), hit: false, start: cursor });
    parts.push({ text: snippet.slice(from, end), hit: true, start: from });
    cursor = end;
  }
  if (cursor < snippet.length) parts.push({ text: snippet.slice(cursor), hit: false, start: cursor });
  return parts;
}

/** The route parameters the notebook page reads to open a source guide or a note (the web's ?source= and ?note=). */
export const FOCUS_SOURCE_PARAM = "source";
export const FOCUS_NOTE_PARAM = "note";

export type NotebookFocus = { kind: "source" | "note"; id: number } | null;

/**
 * Where a passage opens: its notebook, with the source's guide (or the note)
 * already open. A document found through a source folder opens the sources
 * list, since a folder has no guide of its own.
 */
export function passageFocus(passage: Pick<SearchPassage, "kind" | "note_id" | "source_id">): NotebookFocus {
  if (passage.kind === "note" && passage.note_id) return { kind: "note", id: passage.note_id };
  if (passage.kind === "source" && passage.source_id) return { kind: "source", id: passage.source_id };
  return null;
}

/** The route parameters that carry a focus (`?source=12`), as expo-router takes them. */
export function focusParams(focus: NotebookFocus): Record<string, string> {
  if (!focus) return {};
  return { [focus.kind === "note" ? FOCUS_NOTE_PARAM : FOCUS_SOURCE_PARAM]: String(focus.id) };
}

/** The source or note a link asked the notebook page to open, if any. */
export function readNotebookFocus(params: Record<string, string | string[] | undefined>): NotebookFocus {
  for (const [kind, key] of [["source", FOCUS_SOURCE_PARAM], ["note", FOCUS_NOTE_PARAM]] as const) {
    const raw = params[key];
    const id = Number(Array.isArray(raw) ? raw[0] : raw);
    if (Number.isSafeInteger(id) && id > 0) return { kind, id };
  }
  return null;
}

/** "Source" or "Note", then the folder and title: what a passage's line says. */
export function passageName(passage: Pick<SearchPassage, "title" | "folder_name">): string {
  return passage.folder_name ? `${passage.folder_name}/${passage.title}` : passage.title;
}

/** A stable key for a passage in a list (the web's). */
export function passageKey(passage: Pick<SearchPassage, "kind" | "note_id" | "document_id" | "source_id" | "snippet" | "score">): string {
  return `${passage.kind}-${passage.note_id ?? passage.document_id}-${passage.source_id}-${passage.snippet.length}-${passage.score}`;
}
