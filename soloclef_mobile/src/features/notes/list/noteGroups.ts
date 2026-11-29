// The Notes tab's groups: the pinned notes first (the server lists them
// first, as the website's Notes place does), then each notebook's notes under
// the notebook (the notebook of the newest note first), then the notes filed
// in no notebook. Groups with no notes are left out; notes keep the server's
// order (newest edit first) inside each group.
import type { Schemas } from "../../../lib/api/typed";

/** A note as a list shows it: the start of its text, or the passage a search matched. */
export type NoteSummary = Schemas["NoteSummary"];

export type NoteGroup = {
  key: string;
  kind: "pinned" | "notebook" | "unfiled";
  /** The notebook's title; null for the pinned and the unfiled groups, which the tab names itself (groupTitle). */
  title: string | null;
  /** A notebook's own emoji. */
  icon?: string | null;
  notes: NoteSummary[];
};

export function groupNotes(notes: readonly NoteSummary[]): NoteGroup[] {
  const pinned: NoteGroup = { key: "pinned", kind: "pinned", title: null, notes: [] };
  const notebooks = new Map<number, NoteGroup>();
  const unfiled: NoteGroup = { key: "unfiled", kind: "unfiled", title: null, notes: [] };
  for (const note of notes) {
    if (note.pinned) {
      pinned.notes.push(note);
    } else if (note.notebook) {
      const { id, title, icon } = note.notebook;
      let group = notebooks.get(id);
      if (!group) {
        group = { key: `notebook-${id}`, kind: "notebook", title, icon, notes: [] };
        notebooks.set(id, group);
      }
      group.notes.push(note);
    } else {
      unfiled.notes.push(note);
    }
  }
  return [...(pinned.notes.length ? [pinned] : []), ...notebooks.values(), ...(unfiled.notes.length ? [unfiled] : [])];
}

/** The group's heading, as the tab names it. */
export function groupTitle(group: NoteGroup): string {
  if (group.kind === "pinned") return "Pinned";
  if (group.kind === "unfiled") return "Not in a notebook";
  return `${group.icon ? `${group.icon} ` : ""}${group.title ?? ""}`.trim();
}
