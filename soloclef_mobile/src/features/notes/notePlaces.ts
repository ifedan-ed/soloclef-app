// Where a note's pages are, and the search box's rules (the website's
// features/notes/lib/notes-filter.ts).
import type { NoteRef } from "./noteRef";
import { noteRouteId } from "./noteRef";

/** Quiet time after the last keystroke before the Notes tab asks the server (the web's). docs/limits.md, "Notes". */
export const NOTES_SEARCH_DEBOUNCE_MS = 300;

/** The query worth sending: trimmed, inner spaces collapsed. */
export function notesQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** The note's own ref, from a row of a list. */
export function refOf(note: { id: number }): NoteRef {
  return { id: note.id };
}

/** The route of a note's page. */
export function notePath(ref: NoteRef): { pathname: "/note/[id]"; params: { id: string } } {
  return { pathname: "/note/[id]", params: { id: noteRouteId(ref) } };
}

/** The notebook a note is filed in, opened on its Studio pane (where its notes are); null for a note in none. */
export function noteInNotebook(notebook: { id: number } | null): { pathname: "/notebook/[id]"; params: { id: string; pane: "studio" } } | null {
  if (!notebook) return null;
  return { pathname: "/notebook/[id]", params: { id: String(notebook.id), pane: "studio" } };
}
