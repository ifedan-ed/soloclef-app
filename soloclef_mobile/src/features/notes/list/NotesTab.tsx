// The Notes tab (plan §2.4): the account's notes, pinned first, then under
// their notebook (noteGroups.ts), newest edit first in each group, from the
// saved cache when offline. Search notes (by title or text, the server's
// search, asked 300 ms after typing pauses), groups that fold away, New note
// (a notebook, or none, picked on a sheet), and each note's actions on a
// long-press. A note whose save is still on the phone says so. With the keyboard up
// (Search notes) the list ends on it, and a drag of the list puts it away,
// bringing the tab bar back (ui/KeyboardRoom.tsx).
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, SectionList, TextInput, View } from "react-native";

import { useOnline } from "../../../lib/net/net";
import { isWaiting, onChange as onOutboxChange } from "../../../lib/outbox/outbox";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { Header } from "../../../ui/Header";
import { DRAG_DISMISS, KeyboardRoom } from "../../../ui/KeyboardRoom";
import { useColumn } from "../../../ui/layout/useWide";
import { Screen } from "../../../ui/Screen";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, MAX_FONT_SCALE, radius, space, TOUCH } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { usePullRefresh } from "../../../ui/usePullRefresh";
import { openSheet } from "../../sheets/catalog";
import { useAccountScope } from "../../settings/account";
import { noteKey } from "../noteRef";
import { notePath, refOf } from "../notePlaces";
import { useNotesList } from "../useNotesList";
import { groupNotes, groupTitle, type NoteGroup, type NoteSummary } from "./noteGroups";
import { NoteRow } from "./NoteRow";

type Section = { key: string; title: string; group: NoteGroup; data: NoteSummary[] };

export function NotesTab() {
  const st = useStyles();
  const { colors } = useTheme();
  const column = useColumn();
  const online = useOnline();
  const { accountId } = useAccountScope();
  const [raw, setRaw] = useState("");
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const list = useNotesList(accountId, raw);
  const [, setTick] = useState(0);
  useEffect(() => onOutboxChange(() => setTick((n) => n + 1)), []);

  const notes = useMemo(() => list.data ?? [], [list.data]);
  const groups = useMemo(() => groupNotes(notes), [notes]);
  const sections = useMemo<Section[]>(() => groups.map((g) => ({ key: g.key, title: groupTitle(g), group: g, data: folded.has(g.key) ? [] : g.notes })), [groups, folded]);
  const loading = useDelayedFlag(list.isPending);
  // The spinner is for a pull only, never the query's own re-read (the saved list read again on opening), as on
  // the Notebooks home (ui/usePullRefresh.ts). While it was tied to that re-read, the iPhone simulator's Notes tab
  // sat empty, with no "Loading notes…", until a pull (2026-11-12).
  const pull = usePullRefresh(list.refetch);
  const toggle = (key: string) =>
    setFolded((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const empty = list.query ? `No notes match “${list.query}”.` : "No notes yet. Add one with +, in a notebook's Studio, or keep a chat answer with Save to note.";

  return (
    <Screen testID="screen-notes">
      <KeyboardRoom>
        {/* The tabs' one large title (ui/Header.tsx, `large`). */}
        <Header
          large
          title="Notes"
          testID="notes-header"
          right={<IconButton icon="plus" label="New note" hint={!online ? "No connection" : undefined} disabled={!online || !accountId} onPress={() => openSheet("note-new")} testID="notes-new" />}
        />
        <View style={[st.head, column]}>
          <View style={st.search}>
            <Icon name="search" size={18} color={colors.mutedFg} />
            <TextInput
              value={raw}
              onChangeText={setRaw}
              placeholder="Search notes"
              placeholderTextColor={colors.mutedFg}
              style={[st.searchInput, { color: colors.fg }]}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              accessibilityLabel="Search notes"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              testID="notes-search"
            />
            {raw ? <IconButton icon="close" label="Clear search" size={16} onPress={() => setRaw("")} testID="notes-search-clear" /> : null}
          </View>
        </View>
        <SectionList
          sections={sections}
          keyExtractor={(n) => String(n.id)}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={DRAG_DISMISS}
          refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} />}
          contentContainerStyle={[st.list, column]}
          renderSectionHeader={({ section }) => {
            const open = !folded.has(section.key);
            const count = section.group.notes.length;
            return (
              <Pressable
                onPress={() => toggle(section.key)}
                accessibilityRole="button"
                accessibilityLabel={`${section.title}, ${count} ${count === 1 ? "note" : "notes"}`}
                accessibilityState={{ expanded: open }}
                aria-expanded={open}
                style={st.section}
                testID={`notes-group-${section.key}`}
              >
                <Icon name={open ? "down" : "forward"} size={14} color={colors.mutedFg} />
                <Text variant="label" tone="muted" style={st.sectionTitle} accessibilityRole="header" numberOfLines={1}>
                  {section.title}
                </Text>
                <Text variant="caption" tone="muted">
                  {count}
                </Text>
              </Pressable>
            );
          }}
          renderItem={({ item, section }) => {
            const ref = refOf(item);
            return (
              <NoteRow
                note={item}
                groupedBy={section.group.kind}
                waiting={isWaiting(noteKey(ref))}
                onOpen={() => router.push(notePath(ref))}
                onActions={() => openSheet("note-actions", { ref, title: item.title })}
                testID={`note-row-${item.id}`}
              />
            );
          }}
          ListEmptyComponent={
            list.isError && !list.data ? (
              <View style={st.failed} testID="notes-failed">
                <Text tone="muted" style={st.failedText}>
                  {"Couldn't load your notes."}
                </Text>
                <Button small kind="outline" icon="refresh" label="Try again" onPress={() => void list.refetch()} testID="notes-retry" />
              </View>
            ) : list.isPending ? (
              loading ? (
                <Text tone="muted" style={st.empty}>
                  Loading notes…
                </Text>
              ) : null
            ) : (
              <Text tone="muted" style={st.empty} testID="notes-empty">
                {empty}
              </Text>
            )
          }
          testID="notes-list"
        />
      </KeyboardRoom>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  head: { paddingHorizontal: gutter, paddingTop: space[1], paddingBottom: space[2], gap: space[2] },
  search: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: TOUCH, borderRadius: radius.pill, backgroundColor: c.muted, paddingLeft: space[3], paddingRight: space[1] },
  searchInput: { flex: 1, fontSize: 16, lineHeight: 20, paddingVertical: space[2], outlineWidth: 0, outlineStyle: "solid" },
  list: { paddingHorizontal: gutter, paddingBottom: space[10] },
  section: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: TOUCH, paddingTop: space[3] },
  sectionTitle: { flex: 1 },
  failed: { flexDirection: "row", alignItems: "center", gap: space[3], borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space[3], marginTop: space[4] },
  failedText: { flex: 1 },
  empty: { paddingVertical: space[8], textAlign: "center" },
}));
