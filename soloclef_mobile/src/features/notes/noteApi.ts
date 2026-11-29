// A note's read and its save. The read goes through the typed client; the
// save is what the outbox sends (features/notes/noteSave.ts), described here
// so the path, method and body are the server's own (checked by tsc through
// `route` and the BodyOf types, and by tests/api-contract.test.ts).
//
// GET /api/v1/notes/{id} answers the note with its Markdown; PATCH with
// {title, content} saves either or both and answers the note as saved,
// whose `updated_at` the next save's conflict check starts from
// (internal/notes).
import { backend } from "../../lib/api/instance";
import { route, type BodyOf, type PathsWith, type Schemas } from "../../lib/api/typed";
import type { NoteRef } from "./noteRef";

/** The server's limits on a note (internal/notes). docs/limits.md, "Notes". */
export const NOTE_TITLE_MAX = 300;
export const NOTE_CONTENT_MAX = 200_000;

export type Note = Schemas["NoteRead"];

/** The note as the editor holds it. */
export type OpenedNote = {
  title: string;
  content: string;
  /** The server's version of the note: an edit starts from it. */
  updatedAt: string;
  origin: Note["origin"];
  /** The notebook it is filed in, or null. */
  notebook: Note["notebook"];
  /** The notebooks whose chat reads it (the source switch). */
  sources: Note["sources"];
  pinned: boolean;
  /** The notebook whose chat a kept answer came from: where "From a chat" opens. */
  chatNotebookId: number | null;
};

// `satisfies`: tsc fails if the server stops taking these methods there.
const NOTE = "/api/v1/notes/{note_id}" satisfies PathsWith<"get"> & PathsWith<"patch">;

/** Where the note is read: also the outbox's check before a save that waited. */
export function readPath(ref: NoteRef): string {
  return route(NOTE, { note_id: ref.id });
}

export function opened(note: Note): OpenedNote {
  return {
    title: note.title,
    content: note.content,
    updatedAt: note.updated_at,
    origin: note.origin,
    notebook: note.notebook,
    sources: note.sources,
    pinned: note.pinned,
    chatNotebookId: note.chat_notebook_id,
  };
}

export async function openNote(ref: NoteRef): Promise<OpenedNote> {
  return opened(await backend.get(NOTE, { note_id: ref.id }));
}

type NoteChange = NonNullable<BodyOf<typeof NOTE, "patch">>;

/** The request that saves this text: what the outbox keeps and sends. A blank title is left as it is. */
export function saveRequest(ref: NoteRef, title: string, content: string): { method: "PATCH"; path: string; body: NoteChange } {
  const body: NoteChange = title.trim() ? { title, content } : { content };
  return { method: "PATCH", path: readPath(ref), body };
}
