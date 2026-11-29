// Which note. There is one kind (soloclef_api/internal/notes): every note is
// the account's own, a searchable document, filed in at most one notebook
// and readable by the chats of the notebooks it is switched on in. So a note
// is its id, in a route too. (The app once had a notebook's note,
// "n<notebook>-<note>", and a note document, "d<document>"; those routes
// open nothing now, since the ids are not the same notes.)
export type NoteRef = { id: number };

export function noteRouteId(ref: NoteRef): string {
  return String(ref.id);
}

export function parseNoteRouteId(value: string | undefined): NoteRef | null {
  const match = /^(\d+)$/.exec(value ?? "");
  return match ? { id: Number(match[1]) } : null;
}

/** The outbox key, draft key and query key part of one note: the same note, the same key, whoever asks. */
export function noteKey(ref: NoteRef): string {
  return `note:${ref.id}`;
}
