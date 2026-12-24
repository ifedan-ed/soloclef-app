// The Inbox's data: the unread counts (read every 30 s while the Inbox or
// its badge is in front), the server's inbox a page at a time, and marking
// read, which shows at once and goes through the outbox
// (plan §3.3: mark read is one of the changes that can wait; a 404, the item
// deleted elsewhere meanwhile, counts as done). Deleting one item and Clear
// all show at once too but are sent straight away, never queued (they are
// not on the plan's list), and take back a Mark read still waiting for what
// went; a refusal brings the list back from the server. A running job's item
// is never deleted (isRunning): Clear all leaves it. The first
// page of the inbox stays on the phone for 7 days with the rest of the
// cache (plan §3.3, "Saved on the phone"). Polling runs only while the app
// is in front (lib/net/focus.ts), and only while the change stream is not
// connected: with it, an `inbox` notice makes the counts and the list stale
// (lib/live/), and the screen in front reads them again.
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";

import { ApiError } from "../../lib/api/errors";
import { calls } from "../../lib/api/instance";
import type { InboxItem, InboxPage, UnreadCounts } from "../../lib/api/models";
import { accountKey } from "../../lib/api/queryKeys";
import { useStreamLive } from "../../lib/live/current";
import { route } from "../../lib/api/typed";
import { drop as dropWaiting, send as sendLater } from "../../lib/outbox/outbox";
import { pushNative } from "../../lib/push/native";
import { useAccountScope } from "../settings/account";
import { clearsOnlyUnread, INBOX_CATEGORY, INBOX_MORE_PAGE_SIZE, INBOX_PAGE_SIZE, isClearedBy, isRunning, withoutRows, type InboxFilter } from "./inboxModel";

/** The unread count is read every 30 s while the app is in front and the change stream is not connected. docs/limits.md, "Polling". */
export const UNREAD_POLL_MS = 30_000;

/** Whether to read the unread counts again now. Pure. */
export function unreadPollMs(polling: boolean, streamLive: boolean): number | false {
  return polling && !streamLive ? UNREAD_POLL_MS : false;
}

/** Whose Inbox: every notification is the account's own. */
export type InboxScope = { accountId: string | undefined };

const ready = (s: InboxScope): s is { accountId: string } => !!s.accountId;

/** The account's unread counts: the tabs' numbers and the app icon's badge, which the server's pushes set too. */
export const unreadKey = (s: InboxScope) => accountKey(s.accountId ?? "-", "inbox-unread");
export const inboxKey = (s: InboxScope) => accountKey(s.accountId ?? "-", "inbox");

export function useUnreadCounts(scope: InboxScope, polling: boolean) {
  const streamLive = useStreamLive();
  return useQuery({
    queryKey: unreadKey(scope),
    queryFn: () => calls.unreadCounts(),
    enabled: ready(scope),
    refetchInterval: unreadPollMs(polling, streamLive),
  });
}

export const totalUnread = (counts: UnreadCounts | undefined) => counts?.status.total_unread ?? 0;

/** The server's inbox, newest first, its pages joined by `before_date` (the web's cursor). */
export function useInbox(scope: InboxScope) {
  return useInfiniteQuery({
    queryKey: inboxKey(scope),
    queryFn: ({ pageParam }) =>
      calls.inboxPage({ category: INBOX_CATEGORY, limit: pageParam ? INBOX_MORE_PAGE_SIZE : INBOX_PAGE_SIZE, before_date: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.has_more && last.items.length ? last.items[last.items.length - 1].created_at : undefined),
    enabled: ready(scope),
  });
}

/** The inbox's rows, every page loaded. */
export function itemsOf(data: InfiniteData<InboxPage> | undefined): InboxItem[] {
  return (data?.pages ?? []).flatMap((p) => p.items);
}

type Pages = InfiniteData<InboxPage> | undefined;
/** The outbox key of an item's Mark read, waiting or not. */
const readKey = (id: number) => `read:${id}`;
const mapItems = (data: Pages, fn: (i: InboxItem) => InboxItem): Pages =>
  data ? { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map(fn) })) } : data;
/** The counts as they will be once the server has the change, until it is read back; none read yet stays none. */
const withUnread = (c: UnreadCounts | undefined, total_unread: number, recent_unread: number): UnreadCounts | undefined =>
  c ? { ...c, status: { total_unread, recent_unread } } : c;
const oneLess = (c: UnreadCounts | undefined) => withUnread(c, Math.max(0, (c?.status.total_unread ?? 0) - 1), Math.max(0, (c?.status.recent_unread ?? 0) - 1));

/** Marking read: at once on the screen and the counts, then sent (or kept for later) by the outbox. */
export function useInboxActions(scope: InboxScope) {
  const client = useQueryClient();

  const markRead = useCallback(
    (item: InboxItem) => {
      if (item.read) return;
      client.setQueryData<Pages>(inboxKey(scope), (data) => mapItems(data, (i) => (i.id === item.id ? { ...i, read: true } : i)));
      client.setQueryData<UnreadCounts>(unreadKey(scope), oneLess);
      // Deleted elsewhere meanwhile (the website, another phone): a 404, taken as done, and the lists are read again.
      void sendLater("PATCH", route("/api/v1/notifications/{notification_id}/read", { notification_id: item.id }), undefined, { key: readKey(item.id), label: "Mark read", goneIsDone: true });
    },
    [client, scope],
  );

  const markAllRead = useCallback(() => {
    client.setQueryData<Pages>(inboxKey(scope), (data) => mapItems(data, (i) => (i.read ? i : { ...i, read: true })));
    client.setQueryData<UnreadCounts>(unreadKey(scope), (c) => withUnread(c, 0, 0));
    void sendLater("PATCH", "/api/v1/notifications/read-all", undefined, { key: "read-all", label: "Mark all read" });
  }, [client, scope]);

  const refreshAll = useCallback(() => {
    void client.invalidateQueries({ queryKey: inboxKey(scope) });
    void client.invalidateQueries({ queryKey: unreadKey(scope) });
  }, [client, scope]);

  /** Delete one: gone at once; refused, the list is read again (and the error thrown for the screen to say). */
  const deleteItem = useCallback(
    async (item: InboxItem) => {
      client.setQueryData<Pages>(inboxKey(scope), (data) => withoutRows(data, (i) => i.id === item.id));
      if (!item.read) client.setQueryData<UnreadCounts>(unreadKey(scope), oneLess);
      try {
        await calls.deleteNotification(item.id);
      } catch (e) {
        // Deleted already (on the website, another phone): the same outcome.
        if (!(e instanceof ApiError && e.status === 404)) {
          refreshAll();
          throw e;
        }
      }
      // Gone: a Mark read of it still waiting would only meet a 404.
      await dropWaiting(readKey(item.id));
    },
    [client, scope, refreshAll],
  );

  /** Clear all on a tab: what it lists, on the server too (pages not loaded included); then the counts are read again. */
  const clearAll = useCallback(
    async (filter: InboxFilter) => {
      if (!ready(scope)) return;
      const onlyUnread = clearsOnlyUnread(filter);
      const unread = client.getQueryData<UnreadCounts>(unreadKey(scope))?.status.total_unread ?? 0;
      const data = client.getQueryData<InfiniteData<InboxPage>>(inboxKey(scope));
      const rows = itemsOf(data);
      const cleared = rows.filter((i) => isClearedBy(i, filter)).map((i) => i.id);
      // A running job's items stay (isRunning): they are what is left, and their unread what the counts keep.
      const running = rows.filter((i) => isRunning(i) && (!onlyUnread || !i.read));
      const runningUnread = running.filter((i) => !i.read).length;
      const total = onlyUnread ? Math.max(0, (data?.pages[0]?.total ?? 0) - unread + runningUnread) : running.length;
      client.setQueryData<Pages>(inboxKey(scope), (pages) => withoutRows(pages, (i) => isClearedBy(i, filter), total));
      client.setQueryData<UnreadCounts>(unreadKey(scope), (c) => withUnread(c, runningUnread, runningUnread));
      try {
        await calls.clearNotifications(onlyUnread ? { category: INBOX_CATEGORY, filter: "unread" } : { category: INBOX_CATEGORY });
        // Gone: Mark reads of them still waiting would only meet a 404.
        await dropWaiting(cleared.map(readKey));
      } finally {
        // What the server kept (older read pages on Unread) is read back.
        refreshAll();
      }
    },
    [client, scope, refreshAll],
  );

  return { markRead, markAllRead, deleteItem, clearAll };
}

/**
 * The number on the Inbox tab: the inbox's unread, as the web's bell
 * counts it, or null while there is none to show (not read yet, or the read
 * failed: features/inbox/InboxBadge.tsx says why that is no badge). The
 * app's icon shows the same number (plan §6: the badge equals the unread
 * count), and is left as it was when there is none.
 */
export function useInboxBadge(): number | null {
  const { accountId } = useAccountScope();
  const counts = useUnreadCounts({ accountId }, true);
  const count = counts.data ? totalUnread(counts.data) : null;
  // The icon is set on every read of the counts, not only when the number
  // changes. The icon is not the app's alone: a push sets it too (APNs
  // `badge`, FCM data `badge`) while the app is in the background. Keyed on
  // the count alone, the app back in front with the same number in memory
  // (say 0, the push's item since read on the website) never set the icon
  // again, and the push's stale number stayed on it. dataUpdatedAt changes
  // on each successful read (a poll, the stream's `inbox` notice, coming to
  // the front: src/app/_layout.tsx resync() reads every query on screen
  // again on AppState active, staleTime or not; and the read back after
  // Mark read / Clear all), so the icon
  // always ends equal to what the server last said. Setting the same number
  // again costs nothing.
  const readAt = counts.dataUpdatedAt;
  useEffect(() => {
    if (count === null || !pushNative.available) return;
    pushNative.setBadge(count).catch(() => {});
  }, [count, readAt]);
  return count;
}
