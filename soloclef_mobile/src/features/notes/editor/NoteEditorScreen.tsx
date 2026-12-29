// A note (plan §2.4, decision 8): its Markdown, written with a toolbar that
// sits on the keyboard (MarkdownField.tsx), and Preview, drawn natively
// (ui/markdown, the chat's renderer with nothing written hidden). A note
// with text opens in Preview, drawn as its answer was in the chat; an empty
// one opens in Write. Chosen once, as it opens: the owner opened a note kept
// from a chat answer and met its raw Markdown, \( \) and all. A note saves
// itself 2 s after the last edit and on leaving, as on the website. Offline
// the text is kept on the phone and goes when the connection is back; a save
// the server refuses, or one that would replace an edit made elsewhere
// meanwhile, is never dropped: the screen says so and offers what can be
// done. In Preview a citation saved from a chat opens as it does in the chat
// (the web's InlineCitation in its note editor): a web page in the browser
// sheet, and a source's passage on the citation sheet, among the sources of
// the notebook the answer came from (or the one the note is filed in).
import * as Clipboard from "expo-clipboard";
import { useCallback, useMemo, useRef, useState } from "react";
import { Keyboard, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CONFLICT } from "../../../lib/outbox/outbox";
import type { CitationToken } from "../../../lib/render/citations";
import { openInBrowser } from "../../chat/ChatSheets";
import { useSources } from "../../notebooks/notebook/notebookQueries";
import { useAccountScope } from "../../settings/account";
import { Button } from "../../../ui/Button";
import { Header } from "../../../ui/Header";
import { IconButton } from "../../../ui/IconButton";
import { useColumn } from "../../../ui/layout/useWide";
import { KeyboardRoom } from "../../../ui/KeyboardRoom";
import { Markdown } from "../../../ui/markdown/Markdown";
import { ReadingScroll } from "../../../ui/ReadingScroll";
import { Screen } from "../../../ui/Screen";
import { Segmented } from "../../../ui/Segmented";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, MAX_FONT_SCALE, radius, space } from "../../../ui/theme/tokens";
import { useToast } from "../../../ui/Toast";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { NOTE_CONTENT_MAX, NOTE_TITLE_MAX } from "../noteApi";
import { parseNoteRouteId } from "../noteRef";
import { openSheet } from "../../sheets/catalog";
import { useNoteEditor } from "../useNoteEditor";
import { MarkdownField } from "./MarkdownField";

type Mode = "write" | "preview";

export function NoteEditorScreen({ id }: { id: string | undefined }) {
  const st = useStyles();
  // The toolbar's padding for the home indicator goes behind the keyboard (MarkdownField.tsx's ToolbarDock).
  const { bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const column = useColumn();
  const toast = useToast();
  const { accountId } = useAccountScope();
  const ref = useMemo(() => parseNoteRouteId(id), [id]);
  const note = useNoteEditor(accountId, ref);
  const [chosen, setMode] = useState<Mode | null>(null);
  const input = useRef<TextInput>(null);
  const loading = useDelayedFlag(!note.ready && note.opened.isPending);
  // A kept answer's citations are its chat's notebook's sources; a note written there, its own notebook's.
  const notebookId = note.opened.data?.chatNotebookId ?? note.opened.data?.notebook?.id ?? null;
  const sources = useSources({ accountId, notebookId: notebookId ?? Number.NaN, focused: false }).data;
  const onCitation = useCallback(
    (token: CitationToken) => {
      const scope = { accountId };
      if (token.kind === "url") openInBrowser(token.url);
      // An email's or app's chip opens its own sheet (ui/markdown/CitationChip.tsx), so it never comes here.
      else if (token.kind === "run" || token.kind === "source") return;
      else if (notebookId !== null && !token.isDocsChunk && token.chunkId > 0) openSheet("citation", { scope, notebookId, chunkId: token.chunkId, sources: sources ?? [] });
    },
    [accountId, notebookId, sources],
  );

  if (!ref) {
    return (
      <Screen edges={["top", "left", "right", "bottom"]} testID="screen-note">
        <Header title="Note" testID="note-header" />
        <View style={st.message}>
          <Text tone="muted">{"This note's link is not one the app knows."}</Text>
        </View>
      </Screen>
    );
  }

  // Set once, while the note first renders with its text (React's derived state, no effect: no frame in the other mode).
  if (chosen === null && note.ready) setMode(note.content.trim() ? "preview" : "write");
  const mode: Mode = chosen ?? "preview";
  const title = note.title.trim() || (note.ready ? "Untitled note" : "Note");
  return (
    <Screen edges={["top", "left", "right"]} testID="screen-note">
      <Header
        title={title}
        subtitle={note.opened.data?.notebook ? `${note.opened.data.notebook.title} · saves as you type` : "Note · saves as you type"}
        right={
          <>
            {note.line.showSave ? <Button small label="Save" icon="check" onPress={note.saveNow} testID="note-save" feelAs="approve" /> : null}
            <IconButton
              icon="ellipsis"
              label="Note options"
              disabled={!note.ready}
              onPress={() => openSheet("note-actions", { ref, title: note.title, fromEditor: true, flushNow: note.flushNow })}
              testID="note-menu-open"
            />
          </>
        }
        testID="note-header"
      />
      {!note.ready ? (
        <View style={st.message} testID="note-loading">
          {note.opened.error ? (
            <Text tone="danger">{`This note couldn't be opened. ${note.opened.error instanceof Error ? note.opened.error.message : ""}`}</Text>
          ) : loading ? (
            <Text tone="muted">Opening the note…</Text>
          ) : null}
        </View>
      ) : (
        <KeyboardRoom offset={-bottom}>
          <View style={[st.fill, column]}>
            <View style={st.top}>
              <Segmented<Mode>
                value={mode}
                onChange={(m) => {
                  if (m === "preview") Keyboard.dismiss();
                  setMode(m);
                }}
                label="Write or preview the note"
                options={[
                  { value: "write", label: "Write", testID: "note-mode-write" },
                  { value: "preview", label: "Preview", testID: "note-mode-preview" },
                ]}
                testID="note-mode"
              />
              <Text variant="caption" tone={note.line.tone} accessibilityLiveRegion="polite" testID="note-status" numberOfLines={2}>
                {note.line.text}
              </Text>
              {note.opened.data?.sources.length ? (
                <Text variant="caption" tone="muted" testID="note-is-source">
                  {`Read by the chat of ${note.opened.data.sources.map((nb) => nb.title).join(", ")}`}
                </Text>
              ) : null}
              <Problem note={note} onCopy={(text) => Clipboard.setStringAsync(text).then(() => toast("Your text is copied"), () => toast("Could not copy", { error: true }))} />
            </View>
            {mode === "write" ? (
              <>
                <TextInput
                  value={note.title}
                  onChangeText={(t) => note.edit({ title: t })}
                  placeholder="Title"
                  placeholderTextColor={colors.mutedFg}
                  maxLength={NOTE_TITLE_MAX}
                  style={[st.title, { color: colors.fg }]}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                  accessibilityLabel="Note title"
                  returnKeyType="next"
                  onSubmitEditing={() => input.current?.focus()}
                  submitBehavior="submit"
                  testID="note-title"
                  />
                <MarkdownField
                  value={note.content}
                  onChange={(content) => note.edit({ content })}
                  maxLength={NOTE_CONTENT_MAX}
                  placeholder="Write in Markdown: **bold**, _italic_, - lists, # headings"
                  accessibilityLabel="Note text, in Markdown"
                  inputRef={input}
                  testID="note-body"
                />
              </>
            ) : (
              <ReadingScroll contentContainerStyle={st.preview} testID="note-preview">
                {note.content.trim() ? <Markdown text={note.content} showHtml onCitation={onCitation} testID="note-markdown" /> : <Text tone="muted">Nothing to preview yet.</Text>}
              </ReadingScroll>
            )}
          </View>
        </KeyboardRoom>
      )}
    </Screen>
  );
}

function Problem({ note, onCopy }: { note: ReturnType<typeof useNoteEditor>; onCopy: (text: string) => void }) {
  const st = useStyles();
  const r = note.refusal;
  if (!r) return null;
  const conflict = r.status === CONFLICT;
  return (
    <View style={[st.problem, conflict ? st.problemWarn : st.problemDanger]} accessibilityRole="alert" testID="note-problem">
      <Text variant="small">
        {conflict
          ? "This note was changed somewhere else (on the website, or another device) after this phone's edit began. Keep yours to replace it, or take the other version: yours stays under More → Not saved."
          : `The server didn't take this save: ${r.reason}. Your text is kept.`}
      </Text>
      <View style={st.actions}>
        {conflict ? (
          <>
            <Button small label="Keep mine" onPress={note.keepMine} testID="note-keep-mine" />
            <Button small kind="outline" label="Use the other version" onPress={() => void note.takeTheirs()} testID="note-take-theirs" />
          </>
        ) : (
          <>
            <Button small kind="outline" icon="copy" label="Copy my text" onPress={() => onCopy(r.text ?? note.content)} testID="note-copy" />
            <Button small kind="ghost" label="Dismiss" onPress={note.dismiss} testID="note-dismiss" />
          </>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  message: { padding: gutter },
  top: { paddingHorizontal: gutter, paddingTop: space[2], gap: space[2] },
  title: { paddingHorizontal: gutter, paddingTop: space[3], paddingBottom: space[1], fontSize: 20, lineHeight: 26, fontWeight: "600", outlineWidth: 0, outlineStyle: "solid" },
  preview: { padding: gutter, paddingBottom: space[10] },
  problem: { borderRadius: radius.md, padding: space[3], gap: space[2], borderWidth: 1 },
  problemWarn: { borderColor: c.warningText, backgroundColor: c.panel },
  problemDanger: { borderColor: c.dangerText, backgroundColor: c.panel },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
}));
