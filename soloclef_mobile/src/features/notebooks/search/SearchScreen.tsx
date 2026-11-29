// Search (plan §2.1): notebook names, at once, from the list already on the
// phone (so it works offline), and "Found inside notebooks" from the server
// once typing pauses: the notebooks whose sources or notes match, with the
// passages. A notebook opens on its page; a passage opens the notebook on
// the source's guide, or on the note. The web's own rules and limits
// (search/contentSearch.ts). Opened to type in, the box takes the keyboard
// as the page opens; the results end on the keyboard and a drag of them puts
// it away (ui/KeyboardRoom.tsx).
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, View } from "react-native";

import { calls } from "../../../lib/api/instance";
import type { Notebook, SearchNotebookHit, SearchPassage } from "../../../lib/api/models";
import { accountKey } from "../../../lib/api/queryKeys";
import { Header } from "../../../ui/Header";
import { Icon } from "../../../ui/Icon";
import { DRAG_DISMISS, KeyboardRoom } from "../../../ui/KeyboardRoom";
import { Screen } from "../../../ui/Screen";
import { Text } from "../../../ui/Text";
import { TextField } from "../../../ui/TextField";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space, TOUCH } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { feel } from "../../../ui/haptics";
import { useAccountScope } from "../../settings/account";
import { homeSections, notebookIcon, relativeTime } from "../home/homeSections";
import { NotebookCard } from "../home/NotebookCard";
import { CONTENT_SEARCH_MAX_CHARS, CONTENT_SEARCH_MIN_CHARS, focusParams, passageFocus, passageKey, passageName, snippetParts } from "./contentSearch";
import { useContentSearch } from "./useContentSearch";

const openNotebook = (id: number, params: Record<string, string> = {}) => router.push({ pathname: "/notebook/[id]", params: { id: String(id), ...params } });

export function SearchScreen() {
  const st = useStyles();
  const { accountId } = useAccountScope();
  const [query, setQuery] = useState("");
  const list = useQuery({
    queryKey: accountKey(accountId ?? "-", "notebooks"),
    queryFn: calls.notebooks,
    enabled: !!accountId,
  });
  const inside = useContentSearch(accountId, query);
  const spinner = useDelayedFlag(inside.pending);
  const typed = query.trim();
  const titles = typed ? homeSections(list.data ?? [], "all", query).notebooks : [];

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-search">
      <Header title="Search notebooks" />
      <KeyboardRoom>
        <View style={st.box}>
          <TextField
            label="Search notebooks"
            hideLabel
            testID="search-input"
            value={query}
            onChangeText={setQuery}
            placeholder="Notebook names, sources and notes"
            maxLength={CONTENT_SEARCH_MAX_CHARS}
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>
        <FlatList
          data={titles}
          keyExtractor={(n) => String(n.id)}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={DRAG_DISMISS}
          contentContainerStyle={st.body}
          ListHeaderComponent={
            typed ? (
              <Text variant="label" tone="muted" accessibilityRole="header" style={st.sectionTitle} testID="search-titles-heading">
                {titles.length ? "Notebooks" : `No notebooks match “${typed}”.`}
              </Text>
            ) : (
              <Text tone="muted" style={st.hint} testID="search-hint">
                Type a word to find notebooks by name, and what is inside their sources and notes.
              </Text>
            )
          }
          renderItem={({ item }: { item: Notebook }) => <NotebookCard notebook={item} layout="list" onOpen={() => openNotebook(item.id)} />}
          ListFooterComponent={inside.active ? <InsideResults query={inside.query} hits={inside.hits} settled={inside.settled} failed={inside.failed} spinner={spinner} /> : typed.length > 0 && typed.length < CONTENT_SEARCH_MIN_CHARS ? <InsideHint /> : null}
        />
      </KeyboardRoom>
    </Screen>
  );
}

function InsideHint() {
  const st = useStyles();
  return (
    <Text variant="caption" tone="muted" style={st.sectionTitle}>
      One more character to search inside notebooks.
    </Text>
  );
}

/** The "Found inside notebooks" section: each notebook with its matching passages. */
function InsideResults({ query, hits, settled, failed, spinner }: { query: string; hits: SearchNotebookHit[]; settled: boolean; failed: boolean; spinner: boolean }) {
  const st = useStyles();
  const count = settled ? (hits.length === 0 ? "No notebooks with matches" : hits.length === 1 ? "1 notebook with matches" : `${hits.length} notebooks with matches`) : "";
  return (
    <View style={st.inside} testID="search-inside">
      <View style={st.insideHead}>
        <Text variant="label" tone="muted" accessibilityRole="header">
          Found inside notebooks
        </Text>
        {spinner ? <Icon name="refresh" size={14} /> : null}
      </View>
      <Text variant="caption" tone="muted" accessibilityLiveRegion="polite" testID="search-inside-count">
        {count}
      </Text>
      {failed ? (
        <Text variant="small" tone="muted" testID="search-inside-failed">
          Couldn’t search inside notebooks. Try again in a moment.
        </Text>
      ) : settled && hits.length === 0 ? (
        <Text variant="small" tone="muted" testID="search-inside-empty">
          Nothing inside your notebooks matches “{query}”.
        </Text>
      ) : null}
      <View style={[st.hits, spinner && st.dimmed]}>
        {hits.map((hit) => (
          <Hit key={hit.id} hit={hit} />
        ))}
      </View>
    </View>
  );
}

function Hit({ hit }: { hit: SearchNotebookHit }) {
  const st = useStyles();
  const { colors } = useTheme();
  const when = `Updated ${relativeTime(hit.updated_at)}`;
  return (
    <View style={st.hit} testID={`search-hit-${hit.id}`} accessibilityLabel={hit.title}>
      <Pressable
        testID={`search-hit-${hit.id}-open`}
        accessibilityRole="button"
        accessibilityLabel={`${hit.title}, ${when}. Open the notebook`}
        onPress={() => {
          feel("choice");
          openNotebook(hit.id);
        }}
        style={({ pressed }) => [st.hitHead, pressed && { backgroundColor: colors.muted }]}
      >
        <Text style={st.hitEmoji} accessibilityElementsHidden importantForAccessibility="no">
          {notebookIcon(hit)}
        </Text>
        <Text variant="label" numberOfLines={1} style={st.hitTitle}>
          {hit.title}
        </Text>
        <Text variant="caption" tone="muted">
          {when}
        </Text>
      </Pressable>
      {hit.passages.map((passage) => (
        <Passage key={passageKey(passage)} notebookId={hit.id} passage={passage} />
      ))}
    </View>
  );
}

function Passage({ notebookId, passage }: { notebookId: number; passage: SearchPassage }) {
  const st = useStyles();
  const { colors } = useTheme();
  const kind = passage.kind === "note" ? "Note" : "Source";
  const name = passageName(passage);
  const focus = passageFocus(passage);
  const target = focus ? (focus.kind === "note" ? "Opens the note" : "Opens the source guide") : "Opens the notebook's sources";
  return (
    <Pressable
      testID={`search-passage-${passage.kind}-${passage.note_id ?? passage.document_id ?? passage.source_id ?? 0}`}
      accessibilityRole="button"
      accessibilityLabel={`${kind}: ${name}. ${passage.snippet}`}
      accessibilityHint={target}
      onPress={() => {
        feel("choice");
        openNotebook(notebookId, focusParams(focus));
      }}
      style={({ pressed }) => [st.passage, pressed && { backgroundColor: colors.muted }]}
    >
      <View style={st.passageHead}>
        <Icon name={passage.kind === "note" ? "notes" : passage.folder_name ? "folder" : "document"} size={14} color={colors.mutedFg} />
        <Text variant="caption" tone="muted" numberOfLines={1} style={st.passageName}>
          {name}
        </Text>
      </View>
      <Text variant="small" numberOfLines={3}>
        {snippetParts(passage.snippet, passage.highlights ?? []).map((part) =>
          part.hit ? (
            <Text key={part.start} variant="small" style={{ backgroundColor: colors.highlight, color: "#0a0a0a" }}>
              {part.text}
            </Text>
          ) : (
            <Text key={part.start} variant="small">
              {part.text}
            </Text>
          ),
        )}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  box: { paddingHorizontal: gutter, paddingVertical: space[2] },
  body: { paddingBottom: space[8] },
  sectionTitle: { paddingHorizontal: gutter, paddingTop: space[2], paddingBottom: space[1] },
  hint: { padding: gutter },
  inside: { paddingHorizontal: gutter, paddingTop: space[4], gap: space[2] },
  insideHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  hits: { gap: space[3] },
  dimmed: { opacity: 0.7 },
  hit: { borderWidth: 1, borderColor: c.border, borderRadius: radius.lg, backgroundColor: c.card, padding: space[2], gap: 2 },
  hitHead: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: TOUCH, paddingHorizontal: space[2], borderRadius: radius.md },
  hitEmoji: { fontSize: 18, lineHeight: 24 },
  hitTitle: { flex: 1, minWidth: 0 },
  passage: { minHeight: TOUCH, paddingHorizontal: space[2], paddingVertical: space[2], borderRadius: radius.md, gap: 2 },
  passageHead: { flexDirection: "row", alignItems: "center", gap: space[1] },
  passageName: { flexShrink: 1 },
}));
