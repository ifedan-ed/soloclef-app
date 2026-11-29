// The Studio pane (plan §2.5): the nine tiles, and the notebook's outputs
// with their status, phase and progress (polled every 4 s while one is
// being made: notebookQueries.ts), newest first. A tile opens the Generate
// sheet at its kind; a finished output opens its page; … opens its menu
// (Try again, Rename, Share publicly, Keep offline, Delete, Made with). An
// output this phone started says so when it finishes (a toast, and a push
// notification once the backend's B9 is deployed: lib/push/). The notebook's notes are in the same list,
// newest first (features/notes/studio/studioItems.ts), each opening its
// editor, with Add note under it, as on the website. Add note is one
// request, never queued: offline it is off.
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { FlatList, Pressable, useWindowDimensions, View } from "react-native";

import type { StudioOutput } from "../../lib/api/models";
import { failureText } from "../../lib/api/errors";
import { useOnline } from "../../lib/net/net";
import { STUDIO_TILES, type StudioKind } from "../../lib/studio/catalog";
import { KINDS, WORDS } from "../../lib/studio/labels";
import { justFinished, loadStarted, startedHere } from "../../lib/studio/notify";
import { Button } from "../../ui/Button";
import { feel } from "../../ui/haptics";
import { Icon, type IconName } from "../../ui/Icon";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { createNote, refreshNotes } from "../notes/noteActions";
import { notePath } from "../notes/notePlaces";
import { StudioNoteRow } from "../notes/studio/StudioNoteRow";
import { studioItems, type StudioNote } from "../notes/studio/studioItems";
import { openSheet } from "../sheets/catalog";
import { useAccountScope } from "../settings/account";
import { OutputRow } from "./OutputRow";

/**
 * The tiles follow the pane's own width, not the screen's: three across from
 * 600 pt (a phone on its side, an iPad with Studio full width), two across
 * below, and below 360 pt (Studio as one of the iPad's three columns) two
 * across with the icon over a two-line name, so no name is cut.
 * docs/limits.md, "Studio".
 */
export const TILES_THREE_ACROSS_FROM = 600;
export const TILES_STACKED_BELOW = 360;

export const KIND_ICONS: Record<StudioKind, IconName> = { audio: "audio", video: "video", report: "report", slides: "slides", mindmap: "mindmap", flashcards: "flashcards", quiz: "quiz", data_table: "table", infographic: "infographic" };

export function openOutput(notebookId: number, outputId: number): void {
  router.push({ pathname: "/notebook/[id]/output/[outputId]", params: { id: String(notebookId), outputId: String(outputId) } });
}

export function StudioPane({ notebookId, outputs, notes, loading }: { notebookId: number; outputs: StudioOutput[] | undefined; notes?: StudioNote[]; loading: boolean }) {
  const st = useStyles();
  const window = useWindowDimensions();
  const [paneWidth, setPaneWidth] = useState<number | null>(null);
  const width = paneWidth ?? window.width;
  const toast = useToast();
  const online = useOnline();
  const client = useQueryClient();
  const { accountId } = useAccountScope();
  const [adding, setAdding] = useState(false);
  const items = studioItems(outputs, notes);
  useFinishedToasts(outputs);

  const addNote = async () => {
    if (!accountId) return;
    setAdding(true);
    try {
      const note = await createNote(notebookId);
      refreshNotes(client, accountId, notebookId);
      router.push(notePath({ id: note.id }));
    } catch (e) {
      toast(failureText(e, "Couldn't create the note."), { error: true });
    } finally {
      setAdding(false);
    }
  };

  return (
    <View style={st.fill} testID="pane-studio" onLayout={(e) => setPaneWidth(Math.round(e.nativeEvent.layout.width))}>
      <FlatList
        data={items}
        keyExtractor={(item) => (item.type === "output" ? `output-${item.output.id}` : `note-${item.note.id}`)}
        renderItem={({ item }) =>
          item.type === "output" ? (
            <OutputRow notebookId={notebookId} output={item.output} onOpen={() => openOutput(notebookId, item.output.id)} />
          ) : (
            <StudioNoteRow
              note={item.note}
              notebookId={notebookId}
              onOpen={() => router.push(notePath({ id: item.note.id }))}
              onActions={() => openSheet("note-actions", { ref: { id: item.note.id }, title: item.note.title })}
              testID={`studio-note-${item.note.id}`}
            />
          )
        }
        ListHeaderComponent={
          <View style={st.head}>
            <View style={st.headRow}>
              <Text variant="label" tone="muted" accessibilityRole="header">
                Generate
              </Text>
              <Button small kind="secondary" icon="studio" label="Generate" onPress={() => openSheet("generate", { notebookId })} testID="studio-generate" />
            </View>
            <View style={st.tiles} testID="studio-tiles">
              {STUDIO_TILES.map((tile) => (
                <Tile key={tile.kind} kind={tile.kind} wide={width >= TILES_THREE_ACROSS_FROM} stacked={width < TILES_STACKED_BELOW} onPress={() => openSheet("generate", { notebookId, kind: tile.kind })} />
              ))}
            </View>
            <View style={st.rule} />
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <View style={st.empty} testID="studio-empty">
              <Icon name="studio" size={24} />
              <Text variant="subheading">{WORDS.studio_empty_title}</Text>
              <Text tone="muted" style={{ textAlign: "center" }}>
                {WORDS.studio_empty}
              </Text>
            </View>
          )
        }
        contentContainerStyle={st.list}
      />
      <View style={st.strip}>
        <Button kind="secondary" icon="notes" label="Add note" busy={adding} disabled={!online || !accountId} onPress={() => void addNote()} testID="studio-add-note" accessibilityHint={online ? undefined : "No connection"} />
      </View>
    </View>
  );
}

function Tile({ kind, wide, stacked, onPress }: { kind: StudioKind; wide: boolean; stacked: boolean; onPress: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const words = KINDS[kind];
  return (
    <Pressable
      testID={`studio-tile-${kind}`}
      accessibilityRole="button"
      accessibilityLabel={words.label}
      accessibilityHint={words.tooltip}
      onPress={() => {
        feel("choice");
        onPress();
      }}
      style={({ pressed }) => [st.tile, wide && st.tileWide, stacked && st.tileStacked, pressed && { backgroundColor: colors.muted }]}
    >
      <Icon name={KIND_ICONS[kind]} size={18} color={colors.mutedFg} />
      <Text variant="label" numberOfLines={stacked ? 2 : 1} style={[st.tileLabel, stacked && st.tileLabelStacked]}>
        {words.label}
      </Text>
    </Pressable>
  );
}

/** "Your Studio output is ready" once, for an output this phone started that has just finished. */
function useFinishedToasts(outputs: readonly StudioOutput[] | undefined) {
  const toast = useToast();
  const previous = useRef<Map<number, string> | null>(null);
  useEffect(() => {
    void loadStarted();
  }, []);
  useEffect(() => {
    if (!outputs) return;
    const statuses = new Map(outputs.map((o) => [o.id, o.status as string]));
    const before = previous.current;
    previous.current = statuses;
    if (!before) return;
    for (const output of justFinished(before, outputs, startedHere())) {
      toast(`${output.status === "ready" ? WORDS.notify_ready_title : WORDS.notify_failed_title}: ${output.title}`, { error: output.status !== "ready" });
    }
  }, [outputs, toast]);
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  list: { paddingBottom: space[8] },
  head: { paddingHorizontal: gutter, paddingTop: space[2] },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: space[2] },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  tile: { width: "48%", flexGrow: 1, minHeight: 48, flexDirection: "row", alignItems: "center", gap: space[2], borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.panel, paddingHorizontal: space[3], paddingVertical: space[2] },
  tileWide: { width: "31%" },
  tileLabel: { flex: 1, minWidth: 0 },
  tileStacked: { flexDirection: "column", alignItems: "flex-start", gap: space[1] },
  tileLabelStacked: { flex: 0, alignSelf: "stretch" },
  rule: { height: 1, backgroundColor: c.border, marginVertical: space[4] },
  empty: { paddingHorizontal: gutter, paddingVertical: space[6], gap: space[2], alignItems: "center" },
  strip: { alignItems: "center", paddingHorizontal: gutter, paddingVertical: space[2], borderTopWidth: 1, borderTopColor: c.border },
}));
