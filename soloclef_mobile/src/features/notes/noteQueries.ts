// A note in the query cache: its key (the editor's and the actions sheet's,
// the same note the same key), and the note as opened, for a sheet that
// needs to know where it is filed and which notebooks read it.
import { useQuery } from "@tanstack/react-query";

import { accountKey } from "../../lib/api/queryKeys";
import { openNote } from "./noteApi";
import { noteRouteId, type NoteRef } from "./noteRef";

export function noteQueryKey(accountId: string, ref: NoteRef) {
  return accountKey(accountId, "note", noteRouteId(ref));
}

/** The opened note (read if not cached yet), for a sheet acting on it. */
export function useOpenedNote(accountId: string | undefined, ref: NoteRef | null) {
  return useQuery({ queryKey: noteQueryKey(accountId ?? "-", ref ?? { id: 0 }), queryFn: () => openNote(ref!), enabled: !!accountId && !!ref });
}
