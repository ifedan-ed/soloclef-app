// A notebook (plan §1): the header (Back, its emoji and name with how many
// sources are on under it — a tap opens Customize —, the … menu), the working strip, the audio overview
// playing now (Studio's mini player), the Sources | Chat | Studio switch, and the pane chosen. A pane is drawn only while it is the
// chosen one; what it shows lives in the query cache and the stores, so
// switching back is instant. No swiping between panes: swipes stay with
// tables, maps and PDFs. On a wide screen (layout.ts) the sources dock on
// the left, then all three panes stand side by side and the switch goes.
//
// An untitled notebook names itself (autoTitle.ts): the name comes with the
// chat's stream (data-thread-title-update, features/chat/chatStore.ts) or,
// failing that, by reading the notebook again for a while after a source is
// indexed or a turn ends. A link from Search (?source=, ?note=) opens the
// source's guide or the note over the notebook, once.
//
// The room for the keyboard is the whole page below the header (React
// Native's KeyboardAvoidingView, ui/KeyboardRoom.tsx), placed directly in
// the page's Screen, whose top is the window's: so its offset is 0 (the
// safe-area padding and the header above it are in its own frame), nothing
// is measured, and with the keyboard up the pane switch stays where it is
// while the pane below it, Chat's question box at its foot, ends on the
// keyboard. On a wide screen the three columns end there too.
//
// A notebook the server says is gone (404, 403: deleted elsewhere, access
// taken away) shows a page saying so with Back to notebooks, and is taken
// off the home and out of the 12-hour reopen; one that could not be read
// (offline with nothing saved, a server error) shows the web's sentence and
// Retry. A notebook already on the phone keeps showing offline.
import { useQueryClient } from "@tanstack/react-query";
import { router, useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";

import { errorMessage } from "../../../lib/api/errors";
import { isRunning } from "../../../lib/chat/engine";
import { Button } from "../../../ui/Button";
import { goBack } from "../../../ui/Header";
import { IconButton } from "../../../ui/IconButton";
import { KeyboardRoom } from "../../../ui/KeyboardRoom";
import { Screen } from "../../../ui/Screen";
import { Segmented } from "../../../ui/Segmented";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { ChatPane } from "../../chat/ChatPane";
import { useChatState } from "../../chat/chatStore";
import { useTurnHints } from "../../chat/turn/useTurnHints";
import { useNotebookChat } from "../../chat/useNotebookChat";
import { openSheet } from "../../sheets/catalog";
import { SourcesPane } from "../../sources/SourcesPane";
import { useExplainRequest } from "../../studio/explainStore";
import { MiniPlayer } from "../../studio/MiniPlayer";
import { StudioPane } from "../../studio/StudioPane";
import { useAccountScope } from "../../settings/account";
import { watchTitle } from "../autoTitle";
import { notebookIcon, sourcesLine } from "../home/homeSections";
import { forgetLastNotebook, rememberNotebook } from "../lastNotebook";
import { DOCKED_SOURCES_PT, useNotebookLayout } from "../layout";
import type { NotebookFocus } from "../search/contentSearch";
import { outputWork } from "../working/fromOutputs";
import { setWork } from "../working/workingStore";
import { WorkingStrip } from "../working/WorkingStrip";
import { notePath } from "../../notes/notePlaces";
import { forgetFromList } from "../notebookActions";
import { isGone, refreshAfterTurn, useAutoTitle, useNotebook, useNotebookNotes, useOutputs, useSources } from "./notebookQueries";
import { firstPane, type Pane } from "./panes";

export function NotebookScreen({ notebookId, askedPane, focus }: { notebookId: number; askedPane?: string; focus?: NotebookFocus }) {
  const st = useStyles();
  const focused = useIsFocused();
  const layout = useNotebookLayout();
  const { accountId } = useAccountScope();
  const scope = { accountId, notebookId, focused };
  const notebook = useNotebook(scope);
  const sources = useSources(scope);
  const outputs = useOutputs(scope);
  // The notebook's notes sit in the Studio list with its outputs (features/notes).
  const notes = useNotebookNotes(scope);
  // A link from Search lands on the pane its source or note lives in (the web's mobileTab).
  const [pane, setPane] = useState<Pane | null>(() => (focus?.kind === "source" ? "sources" : focus?.kind === "note" ? "studio" : null));
  const shown: Pane = pane ?? firstPane(notebook.data, askedPane);
  // The chat opens with the notebook, so a turn running on it shows in the strip on every pane.
  const chat = useNotebookChat(scope, { create: shown === "chat" || layout !== "stack" });
  // A turn started elsewhere shows here too: the change stream's notice, or turn-status every 4 s while it is not connected (useTurnHints.ts).
  useTurnHints(scope, chat.engine);
  const slow = useDelayedFlag(notebook.isPending);
  const queryClient = useQueryClient();
  // Nothing on the phone and the server would not give it: gone (404, 403) or not readable now.
  const trouble = !notebook.data && notebook.error ? (isGone(notebook.error) ? "gone" : "failed") : null;

  useEffect(() => {
    if (trouble !== "gone" || !accountId) return;
    forgetFromList(queryClient, { accountId }, notebookId);
    void forgetLastNotebook(accountId, notebookId);
  }, [trouble, queryClient, accountId, notebookId]);

  // "Explain" from a Studio output: show Chat and ask it (features/studio/explainStore.ts).
  useExplainRequest(notebookId, chat.engine, () => setPane("chat"));

  useEffect(() => {
    if (accountId) rememberNotebook(accountId, notebookId);
  }, [accountId, notebookId]);

  useEffect(() => {
    setWork(notebookId, "outputs", outputWork(outputs.data ?? []));
  }, [notebookId, outputs.data]);

  useAutoTitle(scope, notebook.data, sources.data);
  useTurnEndRefresh(chat.engine, notebookId, notebook.data, () => refreshAfterTurn(queryClient, scope));

  // A link from Search (?source=, ?note=, the web's FOCUS_NOTE_PARAM): the
  // source's guide, or the note's page, opened over the notebook once.
  const followed = useRef(false);
  useEffect(() => {
    if (!focus || followed.current) return;
    followed.current = true;
    if (focus.kind === "source") router.push({ pathname: "/notebook/[id]/source/[sourceId]", params: { id: String(notebookId), sourceId: String(focus.id) } });
    else router.push(notePath({ id: focus.id }));
  }, [focus, notebookId]);

  const n = notebook.data;
  const title = n ? n.title || "Untitled notebook" : trouble ? "Notebook" : slow ? "Loading…" : "";
  // The emoji and name open Customize once the notebook is here.
  const canCustomize = !!n;
  const sourcesPane = <SourcesPane notebookId={notebookId} sources={sources.data} loading={sources.isPending} />;
  const chatPane = <ChatPane notebookId={notebookId} notebook={n} sources={sources.data ?? []} chat={chat} />;
  const studioPane = <StudioPane notebookId={notebookId} outputs={outputs.data} notes={notes.data} loading={outputs.isPending || notes.isPending} />;

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-notebook">
      <View style={st.header}>
        <IconButton icon="back" label="Back" onPress={goBack} testID="notebook-back" />
        <Pressable
          testID="notebook-customize"
          accessibilityRole="button"
          accessibilityLabel={canCustomize ? `${title}. Customize its name and emoji` : title}
          disabled={!canCustomize}
          onPress={() => openSheet("notebook-menu", { notebookId, page: "customize" })}
          style={st.identity}
        >
          <Text style={st.emoji} accessibilityElementsHidden importantForAccessibility="no">
            {n ? notebookIcon(n) : ""}
          </Text>
          <Text variant="subheading" accessibilityRole="header" numberOfLines={1} style={st.title} testID="notebook-title">
            {title}
          </Text>
        </Pressable>
        {trouble ? null : <IconButton icon="ellipsis" label="Notebook options" onPress={() => openSheet("notebook-menu", { notebookId })} testID="notebook-menu-open" />}
      </View>
      <KeyboardRoom>
        {trouble ? (
          <View style={st.trouble} testID={`notebook-${trouble}`} accessibilityRole="alert">
            <Text variant="subheading">{trouble === "gone" ? "This notebook is no longer here" : "This notebook could not be loaded."}</Text>
            <Text tone="muted">
              {trouble === "gone"
                ? "It was deleted, or you no longer have access to it."
                : errorMessage(notebook.error, "Check your connection and try again.")}
            </Text>
            {trouble === "failed" ? <Button icon="refresh" label="Retry" busy={notebook.isFetching} onPress={() => void notebook.refetch()} testID="notebook-retry" /> : null}
            <Button kind={trouble === "failed" ? "ghost" : "primary"} label="Back to notebooks" onPress={goBack} testID="notebook-gone-back" />
          </View>
        ) : (
          <>
            {n ? (
              <Pressable testID="notebook-sources-chip" accessibilityRole="button" accessibilityLabel={`${sourcesLine(n, true)}. Show sources`} onPress={() => setPane("sources")} hitSlop={8} style={st.sourcesLine}>
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {sourcesLine(n, true)}
                </Text>
              </Pressable>
            ) : null}
            <WorkingStrip notebookId={notebookId} onShow={setPane} />
            {/* The audio overview playing now, if one is: it outlives its page (features/studio/MiniPlayer.tsx). */}
            <MiniPlayer />
            {layout === "columns" ? (
              <View style={st.columns} testID="notebook-columns">
                <Column title="Sources" testID="column-sources" style={st.sideColumn}>
                  {sourcesPane}
                </Column>
                <Column title="Chat" testID="column-chat" style={st.chatColumn}>
                  {chatPane}
                </Column>
                <Column title="Studio" testID="column-studio" style={[st.sideColumn, st.lastColumn]}>
                  {studioPane}
                </Column>
              </View>
            ) : layout === "docked" ? (
              <View style={st.columns} testID="notebook-docked">
                <Column title="Sources" testID="column-sources" style={st.dockedSources}>
                  {sourcesPane}
                </Column>
                <View style={st.pane}>
                  <Segmented
                    value={shown === "sources" ? "chat" : shown}
                    onChange={setPane}
                    label="Notebook panes"
                    style={st.switch}
                    testID="notebook-panes"
                    options={[
                      { value: "chat", label: "Chat", testID: "pane-tab-chat" },
                      { value: "studio", label: "Studio", testID: "pane-tab-studio" },
                    ]}
                  />
                  <View style={st.pane}>{shown === "studio" ? studioPane : chatPane}</View>
                </View>
              </View>
            ) : (
              <>
                <Segmented
                  value={shown}
                  onChange={setPane}
                  label="Notebook panes"
                  style={st.switch}
                  testID="notebook-panes"
                  options={[
                    { value: "sources", label: "Sources", testID: "pane-tab-sources" },
                    { value: "chat", label: "Chat", testID: "pane-tab-chat" },
                    { value: "studio", label: "Studio", testID: "pane-tab-studio" },
                  ]}
                />
                <View style={st.pane}>
                  {shown === "sources" ? sourcesPane : null}
                  {shown === "chat" ? chatPane : null}
                  {shown === "studio" ? studioPane : null}
                </View>
              </>
            )}
          </>
        )}
      </KeyboardRoom>
    </Screen>
  );
}

/** A pane standing in its own column on a wide screen, named for screen readers. */
function Column({ title, testID, style, children }: { title: string; testID: string; style: object; children: React.ReactNode }) {
  const st = useStyles();
  return (
    <View style={[st.column, style]} testID={testID}>
      <Text variant="caption" tone="muted" accessibilityRole="header" style={st.columnTitle}>
        {title.toUpperCase()}
      </Text>
      <View style={st.pane}>{children}</View>
    </View>
  );
}

/**
 * Once a turn this phone watched has ended: the notebook is read again for a
 * while, the fallback for the automatic name when the chat's stream carried
 * none (autoTitle.ts), as the web does on a turn's end; and the notebook's
 * Studio and Sources are read again (refreshAfterTurn), because the turn may
 * have made an output or added a source there.
 */
function useTurnEndRefresh(engine: ReturnType<typeof useNotebookChat>["engine"], notebookId: number, notebook: Parameters<typeof watchTitle>[1], refresh: () => void) {
  const state = useChatState(engine);
  const running = state ? isRunning(state) : false;
  const was = useRef(running);
  const latest = useRef({ notebook, refresh });
  useEffect(() => {
    latest.current = { notebook, refresh };
  }, [notebook, refresh]);
  useEffect(() => {
    if (was.current && !running) {
      watchTitle(notebookId, latest.current.notebook);
      latest.current.refresh();
    }
    was.current = running;
  }, [running, notebookId]);
}

const useStyles = makeStyles((c) => ({
  header: { flexDirection: "row", alignItems: "center", gap: space[1], minHeight: 52, paddingHorizontal: space[1] },
  identity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 44, borderRadius: radius.sm, paddingHorizontal: space[1] },
  emoji: { fontSize: 20, lineHeight: 26 },
  title: { flex: 1, minWidth: 0 },
  sourcesLine: { alignSelf: "flex-start", marginLeft: 52, marginTop: -6, marginBottom: space[1], paddingHorizontal: space[1] },
  switch: { marginHorizontal: space[4], marginTop: space[2], marginBottom: space[1] },
  pane: { flex: 1 },
  columns: { flex: 1, flexDirection: "row", borderTopWidth: 1, borderTopColor: c.border },
  column: { borderRightWidth: 1, borderRightColor: c.border },
  columnTitle: { paddingHorizontal: space[4], paddingTop: space[2], letterSpacing: 0.5 },
  sideColumn: { flex: 3, minWidth: 0 },
  chatColumn: { flex: 5, minWidth: 0 },
  lastColumn: { borderRightWidth: 0 },
  dockedSources: { width: DOCKED_SOURCES_PT },
  trouble: { padding: space[4], gap: space[3] },
}));
