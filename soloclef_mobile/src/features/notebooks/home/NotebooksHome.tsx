// The Notebooks home (plan §1, §2.1): the title, Search, the featured row,
// All / Recent, grid or list, and + for
// a new notebook, which opens untitled and names itself from its first
// source or question (autoTitle.ts). Each card's menu (… or a long press):
// Rename, Pin, Copy, Delete. A cold start reopens the last notebook used
// within 12 hours (lastNotebook.ts). The list saved on the phone shows at once
// on a cold start and is read again behind it; only a pull shows the spinner.
import { useQuery } from "@tanstack/react-query";
import { router, useIsFocused, useNavigation } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { FlatList, RefreshControl, ScrollView, View, type ViewToken } from "react-native";

import { calls } from "../../../lib/api/instance";
import type { Notebook } from "../../../lib/api/models";
import { accountKey } from "../../../lib/api/queryKeys";
import { useStreamLive } from "../../../lib/live/current";
import { Button } from "../../../ui/Button";
import { Header } from "../../../ui/Header";
import { IconButton } from "../../../ui/IconButton";
import { Screen } from "../../../ui/Screen";
import { Segmented } from "../../../ui/Segmented";
import { Text } from "../../../ui/Text";
import { useToast } from "../../../ui/Toast";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../../ui/theme/tokens";
import { usePullRefresh } from "../../../ui/usePullRefresh";
import { errorMessage } from "../../../lib/api/errors";
import { openSheet } from "../../sheets/catalog";
import { useAccountScope } from "../../settings/account";
import { notebooksRefetchInterval } from "../autoTitle";
import { reopenAtStart } from "../lastNotebook";
import { gridFillers, useHomeColumns } from "../layout";
import { useCreateNotebook, useNotebookActions } from "../notebookActions";
import { homeSections } from "./homeSections";
import { useHomeView } from "./homeView";
import { NotebookCard } from "./NotebookCard";

/** How long the rows near the one gone back to get to be drawn before it is tried again, in ms. */
const ROW_RETRY_MS = 50;

const open = (n: Pick<Notebook, "id">) => router.push({ pathname: "/notebook/[id]", params: { id: String(n.id) } });

export function NotebooksHome() {
  const st = useStyles();
  const toast = useToast();
  const { accountId, error, refetch } = useAccountScope();
  const view = useHomeView();
  // Only when the app started on the home: started on a link to a notebook
  // (a deep link, a notification), the home sits under it unfocused and the
  // last notebook — the one just opened — is not opened a second time on top.
  const focused = useIsFocused();
  // With the change stream connected, a notebook's new name arrives as a `notebooks` notice (lib/live/): no poll.
  const streamLive = useStreamLive();
  const list = useQuery({
    queryKey: accountKey(accountId ?? "-", "notebooks"),
    queryFn: calls.notebooks,
    enabled: !!accountId,
    // A notebook naming itself: its new name is seconds away, so the list is read again until it has it.
    refetchInterval: (q) => (focused && !streamLive ? notebooksRefetchInterval(q.state.data as Notebook[] | undefined) : false),
  });
  // The saved list shows at once and is read again quietly: the spinner is for a pull only (ui/usePullRefresh.ts).
  const pull = usePullRefresh(list.refetch);
  const actions = useNotebookActions(accountId);
  const { create, creating } = useCreateNotebook(
    actions,
    useCallback((n: Notebook) => open(n), []),
    useCallback((e: unknown) => toast(errorMessage(e, "Couldn't create the notebook."), { error: true }), [toast]),
  );

  // Focus is read when the answer comes (spike S3): by then the notebook's own
  // "last used" write, or a screen opened on top, must not open it a second time.
  const navigation = useNavigation();
  useEffect(() => {
    if (!accountId) return;
    reopenAtStart(accountId).then((last) => {
      if (last && navigation.isFocused()) open({ id: last.notebookId });
    });
  }, [accountId, navigation]);

  const { featured, notebooks } = homeSections(list.data ?? [], view.tab);
  // Two cards across on a phone, three or four on a wide screen (layout.ts);
  // a card alone on the last row keeps its column's width: empty cells beside it.
  const columns = useHomeColumns();
  const fillers = view.layout === "grid" ? gridFillers(notebooks.length, columns) : 0;
  const cells: (Notebook | null)[] = fillers ? [...notebooks, ...Array<null>(fillers).fill(null)] : notebooks;
  // Another number of columns is another list to React Native, begun at its top (a folding phone opened or closed):
  // it is taken back to the row of the notebook that was at the top, again as more rows are drawn, until it is touched.
  const grid = useRef<FlatList<Notebook | null>>(null);
  const atTop = useRef<number | null>(null);
  const goTo = useRef<number | null>(null);
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ViewToken<Notebook | null>[] }) => {
    atTop.current = viewableItems.find((v) => v.item)?.item?.id ?? null;
  }, []);
  const retry = useRef<ReturnType<typeof setTimeout>>(undefined);
  useLayoutEffect(() => {
    goTo.current ??= atTop.current;
    return () => clearTimeout(retry.current);
  }, [columns]);
  const stay = () => {
    clearTimeout(retry.current);
    goTo.current = null;
  };
  const backToRow = () => {
    if (goTo.current === null || view.layout !== "grid") return;
    const row = Math.floor(notebooks.findIndex((n) => n.id === goTo.current) / columns);
    if (row > 0) grid.current?.scrollToIndex({ index: row, animated: false });
  };
  const problem = error ?? list.error;
  const menu = (n: Notebook) => openSheet("notebook-card-menu", { notebookId: n.id });

  return (
    <Screen testID="screen-notebooks">
      {/* The tabs' one large title (ui/Header.tsx, `large`). */}
      <Header
        large
        title="Notebooks"
        testID="home"
        right={
          <>
            <IconButton icon="search" label="Search notebooks" onPress={() => router.push("/search")} testID="home-search" />
            <IconButton icon="plus" label="New notebook" disabled={creating || !actions} onPress={() => void create()} testID="home-new" />
          </>
        }
      />
      <View style={st.controls}>
        <Segmented
          value={view.tab}
          onChange={(tab) => { stay(); view.setTab(tab); }}
          label="Show notebooks"
          style={st.tabs}
          testID="home-tabs"
          options={[
            { value: "all", label: "All", testID: "home-tab-all" },
            { value: "recent", label: "Recent", testID: "home-tab-recent" },
          ]}
        />
        <IconButton icon="grid" label="Grid view" selected={view.layout === "grid"} onPress={() => { stay(); view.setLayout("grid"); }} testID="home-grid" />
        <IconButton icon="list" label="List view" selected={view.layout === "list"} onPress={() => { stay(); view.setLayout("list"); }} testID="home-list" />
      </View>
      {problem ? (
        <View style={st.problem} testID="home-error">
          <Text tone="danger">{errorMessage(problem, "Couldn't load notebooks.")}</Text>
          <Button small kind="secondary" icon="refresh" label="Retry" onPress={() => { refetch(); void list.refetch(); }} testID="home-retry" />
        </View>
      ) : null}
      <FlatList
        ref={grid}
        key={view.layout === "grid" ? `grid-${columns}` : "list"}
        onViewableItemsChanged={onViewable}
        onContentSizeChange={backToRow}
        // The row is not drawn yet: near it by the rows' average height, and exactly once it is.
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          grid.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
          retry.current = setTimeout(() => grid.current?.scrollToIndex({ index, animated: false }), ROW_RETRY_MS);
        }}
        onTouchStart={stay}
        onScrollBeginDrag={stay}
        data={cells}
        numColumns={view.layout === "grid" ? columns : 1}
        keyExtractor={(n, i) => (n ? String(n.id) : `filler-${i}`)}
        columnWrapperStyle={view.layout === "grid" ? st.columns : undefined}
        contentContainerStyle={view.layout === "grid" ? st.gridBody : st.listBody}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} />}
        ListHeaderComponent={
          featured.length ? (
            <View style={st.featured}>
              <Text variant="label" tone="muted" accessibilityRole="header" style={st.sectionTitle}>
                Featured notebooks
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.featuredRow}>
                {featured.map((n) => (
                  <View key={n.id} style={st.featuredCard}>
                    <NotebookCard notebook={n} layout="grid" featured onOpen={() => open(n)} onMenu={() => menu(n)} />
                  </View>
                ))}
              </ScrollView>
              <Text variant="label" tone="muted" accessibilityRole="header" style={st.sectionTitle}>
                {view.tab === "all" ? "All notebooks" : "Recent notebooks"}
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => (item ? <NotebookCard notebook={item} layout={view.layout} onOpen={() => open(item)} onMenu={() => menu(item)} /> : <View style={st.filler} />)}
        ListEmptyComponent={
          list.isSuccess ? (
            <View style={st.empty} testID="home-empty">
              <Text tone="muted">No notebooks yet. Create one to start collecting sources.</Text>
              <Button kind="outline" icon="plus" label="Create notebook" busy={creating} onPress={() => void create()} testID="home-empty-new" />
            </View>
          ) : null
        }
      />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  controls: { flexDirection: "row", alignItems: "center", gap: space[1], paddingLeft: gutter, paddingRight: space[1], paddingVertical: space[2] },
  tabs: { flex: 1 },
  problem: { marginHorizontal: gutter, padding: space[3], gap: space[2], borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  columns: { gap: space[3], paddingHorizontal: gutter },
  gridBody: { gap: space[3], paddingBottom: space[6] },
  listBody: { paddingBottom: space[6] },
  featured: { gap: space[2] },
  sectionTitle: { paddingHorizontal: gutter },
  featuredRow: { gap: space[3], paddingHorizontal: gutter },
  featuredCard: { width: 168, flexDirection: "row" },
  empty: { padding: gutter, gap: space[3], alignItems: "flex-start" },
  filler: { flex: 1 },
}));
