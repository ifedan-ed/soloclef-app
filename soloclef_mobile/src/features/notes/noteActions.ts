// What a note can do besides change its text (plan §2.4), each one request
// to the server's own route (internal/notes), typed from openapi.json and
// sent at once, never queued: these change where a note lives or who reads
// it, so the person waits for the answer (offline, the rows are off and say
// "No connection"). Only a note's text goes through the outbox (noteSave.ts).
// Every write answers the note as saved.
//
// After any of them, refreshNotes() asks again for what changed: the Notes
// tab's list, each notebook's notes and detail (the web's useRefreshNotes).
import type { QueryClient } from "@tanstack/react-query";

import { backend } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";
import { drop } from "../../lib/outbox/outbox";
import type { Note } from "./noteApi";
import { removeDraft } from "./noteDrafts";
import { noteKey, type NoteRef } from "./noteRef";

/** The title a new note starts with (the web's "New note"). */
export const NEW_NOTE_TITLE = "New note";

const NOTE = "/api/v1/notes/{note_id}";

/** New note: an empty note filed in a notebook, or in none. */
export function createNote(notebookId: number | null): Promise<Note> {
  return backend.post("/api/v1/notes", {}, { title: NEW_NOTE_TITLE, content: "", notebook_id: notebookId });
}

/** Save to note: a chat answer kept as a note, filed in the chat's notebook and linked back to the answer. */
export function keepAnswer(body: { title: string; content: string; notebookId: number; threadId: number; messageId?: number }): Promise<Note> {
  return backend.post("/api/v1/notes", {}, { title: body.title, content: body.content, notebook_id: body.notebookId, thread_id: body.threadId, ...(body.messageId ? { message_id: body.messageId } : {}) });
}

/** File the note in a notebook, or in none (null). */
export function fileNote(ref: NoteRef, notebookId: number | null): Promise<Note> {
  return backend.put(`${NOTE}/notebook`, { note_id: ref.id }, { notebook_id: notebookId });
}

/** The source switch: whether the notebook's chat reads the note. */
export function setNoteSource(ref: NoteRef, notebookId: number, on: boolean): Promise<Note> {
  const params = { note_id: ref.id, notebook_id: notebookId };
  return on ? backend.put(`${NOTE}/sources/{notebook_id}`, params) : backend.delete(`${NOTE}/sources/{notebook_id}`, params);
}

/** Pin it to the top of the Notes list, or not. */
export function setNotePinned(ref: NoteRef, pinned: boolean): Promise<Note> {
  return pinned ? backend.put(`${NOTE}/pin`, { note_id: ref.id }) : backend.delete(`${NOTE}/pin`, { note_id: ref.id });
}

export async function deleteNote(ref: NoteRef): Promise<void> {
  await backend.delete(NOTE, { note_id: ref.id });
}

/** After a note is gone: nothing of it stays on the phone (a save still waiting, its draft). */
export async function forgetNote(accountId: string, ref: NoteRef): Promise<void> {
  await drop(noteKey(ref));
  await removeDraft(accountId, ref);
}

/** What to read again after a note changed: the Notes tab's lists, and each notebook's notes and detail (its counts). */
export function refreshNotes(client: QueryClient, accountId: string, ...notebookIds: (number | null | undefined)[]): void {
  void client.invalidateQueries({ queryKey: accountKey(accountId, "notes") });
  for (const id of notebookIds) {
    if (!id) continue;
    void client.invalidateQueries({ queryKey: accountKey(accountId, "notebook", id, "notes") });
    void client.invalidateQueries({ queryKey: accountKey(accountId, "notebook", id), exact: true });
  }
}
