// What a note can do (plan §2.4), on one sheet, from the note's … menu or a
// long-press on the Notes tab, as the website's note menu offers it
// (internal/notes): Open in notebook (where it is filed), Pin or Unpin, File
// in a notebook (or in none), Use in a notebook's chat (the source switch,
// per notebook), and Delete (confirmed on a page).
//
// Unsaved edits go with the note first (the editor's flushNow). Each action
// is one request, never queued: offline the rows are off and say so. A choice
// that leaves the page runs only once the sheet has gone (close(after)).
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { ScrollView, View } from "react-native";

import { failureText } from "../../lib/api/errors";
import { useOnline } from "../../lib/net/net";
import { Button } from "../../ui/Button";
import type { IconName } from "../../ui/Icon";
import { ListRow } from "../../ui/ListRow";
import { goBack } from "../../ui/Header";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { SwitchRow } from "../../ui/SwitchRow";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { useAccountScope } from "../settings/account";
import { NotebookPickerPage } from "./NotebookPickerPage";
import { opened as asOpened, type Note, type OpenedNote } from "./noteApi";
import { deleteNote, fileNote, forgetNote, refreshNotes, setNotePinned, setNoteSource } from "./noteActions";
import { noteInNotebook } from "./notePlaces";
import { noteQueryKey, useOpenedNote } from "./noteQueries";
import { type NoteRef } from "./noteRef";
import { useNotebooks } from "./useNotebooks";

export type NoteActionsProps = {
  ref: NoteRef;
  title: string;
  /** Opened from the note's own page: Delete leaves it. */
  fromEditor?: boolean;
  /** The editor's unsaved words, sent before an action on the note. */
  flushNow?: () => Promise<void>;
};

type Page = "menu" | "file" | "sources" | "delete";

export { failureText };

export function NoteActionsSheet({ props, close }: SheetContentProps<NoteActionsProps>) {
  const { ref, title, fromEditor, flushNow } = props;
  const st = useStyles();
  const toast = useToast();
  const online = useOnline();
  const client = useQueryClient();
  const pages = useSheetPages<Page>("menu");
  const { accountId } = useAccountScope();
  const notebooks = useNotebooks(accountId);
  const note = useOpenedNote(accountId, ref);
  const current = note.data;
  /** Each write answers the note as saved: it goes into the opened note's cache, and the lists are read again. */
  const saved = (answer: Note, ...notebookIds: (number | null | undefined)[]) => {
    if (!accountId) return;
    client.setQueryData<OpenedNote>(noteQueryKey(accountId, ref), asOpened(answer));
    refreshNotes(client, accountId, current?.notebook?.id, answer.notebook?.id, ...notebookIds);
  };
  const run = async (action: () => Promise<unknown>, failed: string) => {
    try {
      await flushNow?.();
      await action();
    } catch (e) {
      toast(failureText(e, failed), { error: true });
      throw e;
    }
  };
  const name = title.trim() || "Untitled note";

  if (pages.page === "delete") {
    return (
      <View>
        <SheetHeader title="Delete note" onBack={pages.back} onClose={() => close()} testID="note-actions-delete" />
        <View style={st.confirm} accessibilityRole="alert">
          <Text>{`Delete “${name}”? It leaves your notes and every notebook's chat.`}</Text>
          <View style={st.actions}>
            <Button kind="outline" label="Cancel" onPress={pages.back} testID="note-actions-delete-cancel" />
            <Button
              kind="destructive"
              label="Delete"
              feelAs="delete"
              disabled={!online}
              onPress={() =>
                void run(async () => {
                  await deleteNote(ref);
                  if (accountId) {
                    await forgetNote(accountId, ref);
                    refreshNotes(client, accountId, current?.notebook?.id, ...(current?.sources ?? []).map((nb) => nb.id));
                    client.removeQueries({ queryKey: noteQueryKey(accountId, ref) });
                  }
                  toast("Note deleted");
                  close(() => {
                    if (fromEditor) goBack();
                  });
                }, "Couldn't delete the note.").catch(() => {})
              }
              testID="note-actions-delete-confirm"
            />
          </View>
        </View>
      </View>
    );
  }

  if (pages.page === "file") {
    const elsewhere = (notebooks.data ?? []).filter((nb) => nb.id !== current?.notebook?.id);
    return (
      <View>
        <SheetHeader title="File in which notebook?" onBack={pages.back} onClose={() => close()} testID="note-actions-file" />
        {current?.notebook ? (
          <ListRow
            icon="close"
            label="In no notebook"
            detail={`Take it out of ${current.notebook.title}`}
            chevron={false}
            disabled={!online}
            onPress={() =>
              void run(async () => {
                saved(await fileNote(ref, null));
                toast("Filed in no notebook.");
                close();
              }, "That didn't work. Try again.").catch(() => {})
            }
            testID="note-actions-file-none"
          />
        ) : null}
        <NotebookPickerPage
          notebooks={elsewhere}
          loading={notebooks.isPending}
          testID="note-actions-file-pick"
          onPick={(target) =>
            run(async () => {
              saved(await fileNote(ref, target.id), target.id);
              toast(`Filed in ${target.title || "Untitled notebook"}.`);
              close();
            }, "That didn't work. Try again.")
          }
        />
      </View>
    );
  }

  if (pages.page === "sources") {
    const reading = new Set((current?.sources ?? []).map((nb) => nb.id));
    return (
      <View style={st.fill}>
        <SheetHeader title="Use in a notebook's chat" onBack={pages.back} onClose={() => close()} testID="note-actions-sources" />
        <ScrollView contentContainerStyle={st.switches}>
          <Text variant="small" tone="muted">
            On, the notebook&apos;s chat and Studio can read this note, as one of its sources.
          </Text>
          {(notebooks.data ?? []).map((nb) => (
            <SwitchRow
              key={nb.id}
              label={`${nb.icon ? `${nb.icon} ` : ""}${nb.title || "Untitled notebook"}`}
              value={reading.has(nb.id)}
              disabled={!online || !current}
              onChange={(on) =>
                void run(async () => {
                  saved(await setNoteSource(ref, nb.id, on), nb.id);
                }, "That didn't work. Try again.").catch(() => {})
              }
              testID={`note-actions-source-${nb.id}`}
            />
          ))}
        </ScrollView>
      </View>
    );
  }

  const offline = !online ? "No connection" : undefined;
  const inNotebook = noteInNotebook(current?.notebook ?? null);
  const rows: { id: string; label: string; icon: IconName; detail?: string; danger?: boolean; disabled?: boolean; onPress: () => void }[] = [];
  if (inNotebook) rows.push({ id: "open", label: "Open in notebook", icon: "open", detail: "Its Studio, with the note in the list", onPress: () => close(() => router.navigate(inNotebook)) });
  rows.push({
    id: "pin",
    label: current?.pinned ? "Unpin" : "Pin",
    icon: current?.pinned ? "unpin" : "pin",
    detail: offline ?? (current?.pinned ? "Back among the other notes" : "Kept at the top of your notes"),
    disabled: !online || !current,
    onPress: () =>
      void run(async () => {
        saved(await setNotePinned(ref, !current?.pinned));
        close();
      }, "That didn't work. Try again.").catch(() => {}),
  });
  rows.push({ id: "file", label: "File in a notebook", icon: "moveIn", detail: offline ?? (current?.notebook ? `Now in ${current.notebook.title}` : "Now in no notebook"), disabled: !online || !current, onPress: () => pages.push("file") });
  rows.push({ id: "sources", label: "Use in a notebook's chat", icon: "sourceIn", detail: offline ?? (current?.sources.length ? `Read by ${current.sources.map((nb) => nb.title).join(", ")}` : "No notebook's chat reads it yet"), disabled: !online || !current, onPress: () => pages.push("sources") });
  rows.push({ id: "delete", label: "Delete", icon: "delete", danger: true, detail: offline, disabled: !online, onPress: () => pages.push("delete") });

  return (
    <View>
      <SheetHeader title={name} onClose={() => close()} testID="note-actions" />
      <ScrollView>
        <Text variant="caption" tone="muted" style={st.kind} testID="note-actions-kind">
          {current?.notebook ? `${current.notebook.icon ? `${current.notebook.icon} ` : ""}${current.notebook.title}` : current ? "Not in a notebook" : " "}
        </Text>
        {rows.map((r) => (
          <ListRow key={r.id} icon={r.icon} label={r.label} detail={r.detail} danger={r.danger} disabled={r.disabled} chevron={false} onPress={r.onPress} testID={`note-actions-${r.id}`} />
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  fill: { maxHeight: "100%" },
  kind: { paddingHorizontal: space[4], paddingTop: space[3], paddingBottom: space[1] },
  confirm: { padding: space[4], gap: space[4] },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: space[2] },
  switches: { padding: space[4], gap: space[2] },
}));
