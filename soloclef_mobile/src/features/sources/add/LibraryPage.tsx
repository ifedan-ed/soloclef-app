// From your library (the web's library tab): documents already here, by
// title (recent ones until two characters are typed, more pages on Load
// more), and the account's folders as a tree, each tickable; Add N sources
// links them to the notebook.
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";

import { accountKey } from "../../../lib/api/queryKeys";
import { Button } from "../../../ui/Button";
import { Checkbox } from "../../../ui/Checkbox";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { Text } from "../../../ui/Text";
import { InputBox } from "../../../ui/InputBox";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space, TOUCH } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { type DocumentTitle, type Folder, type SourceTarget, sourcesApi } from "../api";
import { documentTypeIcon } from "../documentTypes";
import type { Scope } from "../sourceQueries";

/** A title search needs 2 characters (`2`), as the server's own rule; shorter shows recent documents. docs/limits.md, "Mirrored from the server". */
export const TITLE_SEARCH_MIN_CHARS = 2;

/** Typing pauses 300 ms (`300`) before a search goes, as on the web. docs/limits.md, "Mirrored from the server". */
export const SEARCH_DEBOUNCE_MS = 300;

export type FolderNode = { folder: Folder; children: FolderNode[]; depth: number };

/** The flat folder list as a tree, in the server's order, with each folder's depth. */
export function folderTree(folders: readonly Folder[]): FolderNode[] {
  const byParent = new Map<number | null, Folder[]>();
  for (const f of folders) {
    const list = byParent.get(f.parent_id ?? null) ?? [];
    list.push(f);
    byParent.set(f.parent_id ?? null, list);
  }
  const build = (parent: number | null, depth: number, seen: Set<number>): FolderNode[] =>
    (byParent.get(parent) ?? [])
      .filter((f) => !seen.has(f.id))
      .map((f) => {
        const next = new Set(seen).add(f.id);
        return { folder: f, depth, children: build(f.id, depth + 1, next) };
      });
  return build(null, 0, new Set());
}

/** The tree as rows, open folders showing their children. */
export function flattenTree(nodes: FolderNode[], open: ReadonlySet<number>): FolderNode[] {
  const out: FolderNode[] = [];
  const walk = (list: FolderNode[]) => {
    for (const node of list) {
      out.push(node);
      if (open.has(node.folder.id)) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

export function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

const keyOf = (t: SourceTarget) => `${t.kind}-${t.id}`;

export function LibraryPage({ scope, existing, onAdd, adding }: { scope: Scope; existing: ReadonlySet<string>; onAdd: (targets: SourceTarget[]) => void; adding: boolean }) {
  const st = useStyles();
  const { colors } = useTheme();
  const [query, setQuery] = useState("");
  const term = useDebounced(query.trim(), SEARCH_DEBOUNCE_MS);
  const searching = term.length >= TITLE_SEARCH_MIN_CHARS;
  const [picked, setPicked] = useState<Map<string, SourceTarget & { title: string }>>(new Map());
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [page, setPage] = useState(0);
  const [more, setMore] = useState<DocumentTitle[]>([]);
  const [hasMore, setHasMore] = useState<boolean | null>(null);

  const folders = useQuery({
    queryKey: accountKey(scope.accountId, "folders"),
    queryFn: () => sourcesApi.folders(),
    staleTime: 60_000,
  });
  const documents = useQuery({
    queryKey: accountKey(scope.accountId, "document-titles", searching ? term : ""),
    queryFn: () => sourcesApi.titleSearch(searching ? term : "", 0),
    staleTime: 30_000,
  });
  // A new search starts its pages over (state derived from the term, set during render as React allows).
  const [pagedTerm, setPagedTerm] = useState(term);
  if (pagedTerm !== term) {
    setPagedTerm(term);
    setPage(0);
    setMore([]);
    setHasMore(null);
  }
  const loadMore = async () => {
    const next = page + 1;
    const reply = await sourcesApi.titleSearch(searching ? term : "", next);
    setPage(next);
    setMore((cur) => [...cur, ...reply.items]);
    setHasMore(reply.has_more);
  };
  const allDocuments = useMemo(() => [...(documents.data?.items ?? []), ...more], [documents.data, more]);
  const showMore = hasMore ?? documents.data?.has_more ?? false;
  const tree = useMemo(() => folderTree(folders.data ?? []), [folders.data]);
  const rows = useMemo(() => flattenTree(tree, open), [tree, open]);
  const slow = useDelayedFlag(documents.isPending || folders.isPending);

  const togglePick = (target: SourceTarget, title: string) =>
    setPicked((cur) => {
      const next = new Map(cur);
      const k = keyOf(target);
      if (next.has(k)) next.delete(k);
      else next.set(k, { ...target, title });
      return next;
    });
  const targets = [...picked.values()].map(({ kind, id }) => ({ kind, id }));

  return (
    <View style={st.fill}>
      <View style={st.search}>
        <InputBox label="Search your library" icon="search" placeholder="Search your documents" value={query} onChangeText={setQuery} onClear={() => setQuery("")} autoCapitalize="none" autoCorrect={false} returnKeyType="search" testID="library-search" />
      </View>
      <ScrollView style={st.list} keyboardShouldPersistTaps="handled" contentContainerStyle={st.listBody}>
        {!searching && rows.length ? (
          <View>
            <Text variant="caption" tone="muted" style={st.section} accessibilityRole="header">
              FOLDERS
            </Text>
            {rows.map((node) => {
              const f = node.folder;
              const target = { kind: "folder" as const, id: f.id };
              const already = existing.has(keyOf(target));
              return (
                <View key={f.id} style={[st.row, { paddingLeft: gutter + node.depth * 16 }]} testID={`library-folder-${f.id}`}>
                  {node.children.length ? (
                    <IconButton icon={open.has(f.id) ? "expand" : "forward"} label={open.has(f.id) ? `Collapse ${f.name}` : `Expand ${f.name}`} size={16} onPress={() => setOpen((cur) => { const next = new Set(cur); if (next.has(f.id)) next.delete(f.id); else next.add(f.id); return next; })} testID={`library-folder-${f.id}-expand`} />
                  ) : (
                    <View style={st.spacer} />
                  )}
                  <Icon name="folder" size={18} color={colors.mutedFg} />
                  <Text numberOfLines={1} style={st.name}>
                    {f.name}
                  </Text>
                  {already ? (
                    <Text variant="caption" tone="muted">
                      Added
                    </Text>
                  ) : (
                    <Checkbox checked={picked.has(keyOf(target))} onChange={() => togglePick(target, f.name)} label={`Select folder ${f.name}`} testID={`library-folder-${f.id}-pick`} />
                  )}
                </View>
              );
            })}
          </View>
        ) : null}
        <Text variant="caption" tone="muted" style={st.section} accessibilityRole="header">
          {searching ? "DOCUMENTS MATCHING" : "RECENT DOCUMENTS"}
        </Text>
        {allDocuments.map((doc) => {
          const target = { kind: "document" as const, id: doc.id };
          const already = existing.has(keyOf(target));
          return (
            <View key={doc.id} style={[st.row, { paddingLeft: gutter }]} testID={`library-doc-${doc.id}`}>
              <Icon name={documentTypeIcon(doc.document_type)} size={18} color={colors.mutedFg} />
              <Text numberOfLines={1} style={st.name}>
                {doc.title}
              </Text>
              {already ? (
                <Text variant="caption" tone="muted">
                  Added
                </Text>
              ) : (
                <Checkbox checked={picked.has(keyOf(target))} onChange={() => togglePick(target, doc.title)} label={`Select ${doc.title}`} testID={`library-doc-${doc.id}-pick`} />
              )}
            </View>
          );
        })}
        {documents.isPending ? (
          slow ? (
            <Text tone="muted" style={st.hint}>
              Loading…
            </Text>
          ) : null
        ) : documents.error ? (
          <Text tone="danger" style={st.hint}>
            Couldn’t read your documents. {documents.error.message}
          </Text>
        ) : !allDocuments.length ? (
          <Text tone="muted" style={st.hint} testID="library-none">
            {searching ? "No documents match." : "No documents in your library yet."}
          </Text>
        ) : null}
        {showMore ? <Button small kind="ghost" label="Load more" onPress={() => void loadMore()} testID="library-more" style={st.more} /> : null}
      </ScrollView>
      <View style={st.foot}>
        {picked.size ? (
          <Text variant="caption" tone="muted" numberOfLines={1} testID="library-picked">
            {[...picked.values()].map((p) => p.title).join(", ")}
          </Text>
        ) : null}
        <Button label={targets.length === 0 ? "Add sources" : targets.length === 1 ? "Add 1 source" : `Add ${targets.length} sources`} onPress={() => onAdd(targets)} disabled={!targets.length} busy={adding} testID="library-add" />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1, minHeight: 0 },
  search: { paddingHorizontal: gutter, paddingVertical: space[2] },
  list: { flexGrow: 1, flexShrink: 1 },
  listBody: { paddingBottom: space[2] },
  section: { paddingHorizontal: gutter, paddingTop: space[3], paddingBottom: space[1], letterSpacing: 0.5 },
  row: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: TOUCH, paddingRight: space[1], borderBottomWidth: 1, borderBottomColor: c.border },
  spacer: { width: 20 },
  name: { flex: 1, minWidth: 0 },
  hint: { padding: gutter },
  more: { alignSelf: "center", marginTop: space[2] },
  foot: { padding: gutter, paddingTop: space[2], gap: space[2], borderTopWidth: 1, borderTopColor: c.border, borderRadius: radius.sm },
}));
