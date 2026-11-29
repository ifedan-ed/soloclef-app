// The Inbox tab (plan §2.9): All and Unread with their counts, Mark all
// read, Clear all (the open tab's items, asked first on a sheet), the unread
// badge on the tab (every 30 s), a tap that opens what an item is about, and
// Delete on an item (a swipe or its long-press menu). The inbox comes from
// the server a page at a time; more loads as the list nears its end.
import * as WebBrowser from "expo-web-browser";
import { router, type Href } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, RefreshControl, useWindowDimensions, View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { openAppStore } from "../../lib/appStore/appStore";
import type { InboxItem } from "../../lib/api/models";
import { websiteUrl } from "../../lib/api/server";
import { useOnline } from "../../lib/net/net";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { Screen } from "../../ui/Screen";
import { sheets } from "../../ui/sheets/sheetQueue";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { usePullRefresh } from "../../ui/usePullRefresh";
import { WIDE_PT } from "../../ui/useWide";
import { openSheet } from "../sheets/catalog";
import { useAccountScope } from "../settings/account";
import { InboxItemRow } from "./InboxItemRow";
import { clearConfirmTitle, emptyCopy, isClearedBy, isInboxFilter, tabCounts, visibleItems, type InboxFilter } from "./inboxModel";
import { itemsOf, totalUnread, useInbox, useInboxActions, useUnreadCounts } from "./inboxQueries";
import { InboxTabs } from "./InboxTabs";
import { itemTarget, type Target } from "./targets";

export function InboxScreen({ askedTab }: { askedTab?: string }) {
  const st = useStyles();
  const { width } = useWindowDimensions();
  const { accountId } = useAccountScope();
  const scope = useMemo(() => ({ accountId }), [accountId]);
  const [filter, setFilter] = useState<InboxFilter>(isInboxFilter(askedTab) ? askedTab : "all");
  // A new `?tab=` while the Inbox is open (a push or a link tapped): switch to it.
  const [lastAsked, setLastAsked] = useState(askedTab);
  if (askedTab !== lastAsked) {
    setLastAsked(askedTab);
    if (isInboxFilter(askedTab)) setFilter(askedTab);
  }

  const counts = useUnreadCounts(scope, true);
  const inbox = useInbox(scope);
  const { markRead, markAllRead, deleteItem, clearAll } = useInboxActions(scope);
  const online = useOnline();
  const toast = useToast();

  // The rows' times are worked out from when the list last arrived, not on every render.
  const now = useMemo(() => new Date(), [inbox.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = useMemo(() => visibleItems(itemsOf(inbox.data), filter), [inbox.data, filter]);
  const tabs = tabCounts(inbox.data?.pages[0]?.total, totalUnread(counts.data));

  const loading = inbox.isPending;
  const slow = useDelayedFlag(loading);
  // The list's end and Load more can both ask in the same moment: a page already on its way is waited for, never asked twice.
  const loadMore = () => inbox.hasNextPage && !inbox.isFetchingNextPage && void inbox.fetchNextPage({ cancelRefetch: false });
  // Waits for both, so a pull's spinner stays until the list and the counts have answered.
  const refresh = () => Promise.all([counts.refetch(), inbox.refetch()]);
  // The spinner is for a pull only, never the app's own re-reads (ui/usePullRefresh.ts).
  const pull = usePullRefresh(refresh);

  const open = (item: InboxItem, target: Target) => {
    if (target.kind === "appStore") {
      openAppStore();
      return;
    }
    if (target.kind === "web") {
      sheets.whenClear(() => void WebBrowser.openBrowserAsync(target.href).catch(() => {}));
      return;
    }
    router.push(target.href as Href);
  };

  const remove = (item: InboxItem) =>
    void deleteItem(item).catch((e: unknown) => toast(errorMessage(e, "Couldn't delete it. Try again."), { error: true }));
  const itemMenu = (item: InboxItem) => openSheet("inbox-item-menu", { item, onDelete: () => remove(item) });
  const tabCount = tabs[filter];
  // Nothing Clear all would take: no item on the tab, or only running jobs' (never cleared), and none still to load
  // (the tab's count no more than the items here; not hasNextPage, which on Unread includes pages of read ones).
  const nothingToClear = tabCount <= items.length && !items.some((i) => isClearedBy(i, filter));
  const askClearAll = () => {
    const tab = filter;
    openSheet("confirm", {
      title: clearConfirmTitle(tab),
      confirmLabel: "Clear all",
      destructive: true,
      testID: "inbox-clear-confirm",
      onConfirm: () => clearAll(tab).catch((e: unknown) => toast(errorMessage(e, "Couldn't clear them. Try again."), { error: true })),
    });
  };

  const empty = emptyCopy(filter);
  return (
    <Screen testID="screen-inbox">
      <Header
        large
        title="Inbox"
        right={
          <>
            <Button small kind="ghost" icon="readAll" label="Mark all read" disabled={tabs.unread === 0} onPress={markAllRead} testID="inbox-read-all" />
            <Button
              small
              kind="ghost"
              label="Clear all"
              disabled={!online || loading || nothingToClear}
              accessibilityHint={online ? undefined : "No connection"}
              onPress={askClearAll}
              testID="inbox-clear-all"
            />
          </>
        }
      />
      <InboxTabs value={filter} counts={tabs} onChange={setFilter} />
      {inbox.error ? (
        <View style={st.problem} testID="inbox-error">
          <Text tone="danger">{errorMessage(inbox.error, "Couldn't load notifications.")}</Text>
          <Button small kind="secondary" icon="refresh" label="Retry" onPress={refresh} testID="inbox-retry" />
        </View>
      ) : null}
      <FlatList
        testID="inbox-list"
        data={items}
        keyExtractor={(i) => String(i.id)}
        contentContainerStyle={[st.list, width >= WIDE_PT && st.wide]}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} />}
        onEndReachedThreshold={0.4}
        onEndReached={loadMore}
        renderItem={({ item }) => (
          <InboxItemRow
            item={item}
            target={itemTarget(item, { websiteUrl })}
            now={now}
            onMarkRead={markRead}
            onOpen={open}
            onActions={itemMenu}
            onDelete={remove}
            canDelete={online}
          />
        )}
        ListFooterComponent={
          inbox.hasNextPage ? (
            <View style={st.more}>
              <Button small kind="ghost" label="Load more" busy={inbox.isFetchingNextPage} onPress={loadMore} testID="inbox-load-more" />
            </View>
          ) : null
        }
        ListEmptyComponent={
          loading ? (
            slow ? (
              <Text tone="muted" style={st.empty} testID="inbox-loading">
                Loading…
              </Text>
            ) : null
          ) : (
            <View style={st.emptyBox} testID="inbox-empty">
              <Text variant="label" accessibilityRole="header">
                {empty.title}
              </Text>
              <Text variant="small" tone="muted" style={st.empty}>
                {empty.description}
              </Text>
            </View>
          )
        }
      />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  list: { paddingVertical: space[2], paddingBottom: space[8], gap: space[1] },
  wide: { maxWidth: 720, width: "100%", alignSelf: "center" },
  problem: { marginHorizontal: gutter, marginBottom: space[2], padding: space[3], gap: space[2], borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  more: { alignItems: "center", paddingVertical: space[3] },
  emptyBox: { alignItems: "center", gap: space[1], paddingHorizontal: gutter, paddingVertical: space[10] },
  empty: { textAlign: "center" },
}));
