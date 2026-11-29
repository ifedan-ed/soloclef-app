// A notebook's Studio list, as the website's Studio panel orders it: its
// outputs and its notes in one list, newest first (an output by when it was
// made, a note by when it was last edited). A note row's opening words are
// features/notes/notePreview.ts's, as on the Notes tab.
import type { StudioOutput } from "../../../lib/api/models";
import type { NoteSummary } from "../list/noteGroups";

/** A note filed in the notebook, as the notes list answers it (its opening words, not its whole text). */
export type StudioNote = NoteSummary;

export type StudioItem = { type: "output"; at: string; output: StudioOutput } | { type: "note"; at: string; note: StudioNote };

export function studioItems(outputs: StudioOutput[] | undefined, notes: StudioNote[] | undefined): StudioItem[] {
  const items: StudioItem[] = [
    ...(outputs ?? []).map((output) => ({ type: "output" as const, at: output.created_at, output })),
    ...(notes ?? []).map((note) => ({ type: "note" as const, at: note.updated_at, note })),
  ];
  return items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}
