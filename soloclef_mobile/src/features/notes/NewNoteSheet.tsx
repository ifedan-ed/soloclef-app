// New note from the Notes tab (+): pick the notebook it is filed in, or none,
// then an empty note is made (as the Studio's Add note makes one) and opens
// once the sheet has gone.
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { View } from "react-native";

import { ListRow } from "../../ui/ListRow";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useToast } from "../../ui/Toast";
import { useAccountScope } from "../settings/account";
import { failureText } from "./NoteActionsSheet";
import { NotebookPickerPage } from "./NotebookPickerPage";
import { createNote, refreshNotes } from "./noteActions";
import { notePath } from "./notePlaces";
import { useNotebooks } from "./useNotebooks";

export function NewNoteSheet({ close }: SheetContentProps) {
  const toast = useToast();
  const client = useQueryClient();
  const { accountId } = useAccountScope();
  const notebooks = useNotebooks(accountId);
  const make = async (notebookId: number | null) => {
    if (!accountId) return;
    try {
      const note = await createNote(notebookId);
      refreshNotes(client, accountId, notebookId);
      close(() => router.push(notePath({ id: note.id })));
    } catch (e) {
      toast(failureText(e, "Couldn't create the note."), { error: true });
      throw e;
    }
  };
  return (
    <View>
      <SheetHeader title="New note in which notebook?" onClose={() => close()} testID="note-new" />
      <ListRow icon="notes" label="In no notebook" detail="File it later, or keep it on its own" chevron={false} onPress={() => void make(null).catch(() => {})} testID="note-new-none" />
      <NotebookPickerPage notebooks={notebooks.data ?? []} loading={notebooks.isPending} testID="note-new-pick" onPick={(target) => make(target.id)} />
    </View>
  );
}
