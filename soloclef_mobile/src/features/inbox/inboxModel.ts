// What the Inbox shows, worked out with no server or screen in sight: the
// two tabs (All, Unread), the items in order, the counts on the tabs, the
// time words, the empty states and what Clear all takes, all as the web's
// NotificationsDropdown does them
// (soloclef_web/components/layout/ui/sidebar/NotificationsDropdown.tsx). The
// server keeps one inbox, status, and both tabs are drawn from it.
import type { InfiniteData } from "@tanstack/react-query";

import type { InboxItem, InboxPage } from "../../lib/api/models";

/** The two tabs, in the web's order. */
export type InboxFilter = "all" | "unread";
export const INBOX_FILTERS: readonly { value: InboxFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
];

export function isInboxFilter(value: unknown): value is InboxFilter {
  return INBOX_FILTERS.some((f) => f.value === value);
}

/** The first page is 50 items, each page after it 30: the web's `use-inbox.ts`. docs/limits.md, "Inbox". */
export const INBOX_PAGE_SIZE = 50;
export const INBOX_MORE_PAGE_SIZE = 30;

/**
 * The server's one inbox (GET /api/v1/notifications?category=,
 * internal/notifications), named on every call: the server refuses any
 * other category.
 */
export const INBOX_CATEGORY = "status";

/**
 * The rows a tab shows, in the server's order (newest first, which its
 * `before_date` pages rely on): Unread leaves the read ones out, as marking
 * one read on that tab takes it off at once.
 */
export function visibleItems(items: readonly InboxItem[], filter: InboxFilter): readonly InboxItem[] {
  return filter === "unread" ? items.filter((item) => !item.read) : items;
}

/** The number on each tab: the inbox's total, and its unread total. */
export function tabCounts(total: number | undefined, unreadTotal: number): Record<InboxFilter, number> {
  return { all: total ?? 0, unread: unreadTotal };
}

/** Clear all on a tab: everything it lists; on Unread, only the unread (the web's `features/inbox-clearing/lib/clear-scope.ts`). */
export function clearsOnlyUnread(filter: InboxFilter): boolean {
  return filter === "unread";
}

/**
 * A job still running (a file being read, a connector syncing): the server
 * never deletes its item, as the job is still updating it (backend
 * app/notifications/api/deletion.py, JOB_RUNNING; the web's
 * `features/inbox-clearing/lib/clear-scope.ts`). Clear all leaves it and the
 * row offers no Delete until the job has finished.
 */
export function isRunning(item: { metadata?: unknown }): boolean {
  return (item.metadata as { status?: unknown } | null | undefined)?.status === "in_progress";
}

/** Whether an item goes when a tab's Clear all is confirmed: never a running job's. */
export function isClearedBy(item: Pick<InboxItem, "read"> & { metadata?: unknown }, filter: InboxFilter): boolean {
  return (!clearsOnlyUnread(filter) || !item.read) && !isRunning(item);
}

/** The question Clear all asks first: the web's words, per tab. */
export function clearConfirmTitle(filter: InboxFilter): string {
  if (filter === "unread") return "Clear all unread notifications?";
  return "Clear all notifications?";
}

/** The pages without the rows that went; the inbox's total (on its first page, where the tab reads it) less as many, or `total` when given. */
export function withoutRows(data: InfiniteData<InboxPage> | undefined, gone: (i: InboxItem) => boolean, total?: number): InfiniteData<InboxPage> | undefined {
  if (!data) return data;
  let removed = 0;
  const pages = data.pages.map((p) => {
    const items = p.items.filter((i) => !gone(i));
    removed += p.items.length - items.length;
    return { ...p, items };
  });
  return { ...data, pages: pages.map((p, n) => (n === 0 ? { ...p, total: total ?? Math.max(0, p.total - removed) } : p)) };
}

/** "999" stays; "1200" becomes "1k+" (the web's `formatNotificationCount`). */
export function formatCount(count: number): string {
  if (count <= 999) return String(count);
  return `${Math.floor(count / 1000)}k+`;
}

/** "now", "5m ago", "3h ago", "2d ago", "1w ago": the web's `formatTime`. */
export function formatTime(iso: string, now: Date = new Date()): string {
  const when = new Date(iso).getTime();
  if (Number.isNaN(when)) return "now";
  const diffMs = now.getTime() - when;
  const mins = Math.floor(diffMs / 60_000);
  const hours = Math.floor(diffMs / 3_600_000);
  const days = Math.floor(diffMs / 86_400_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

/** The empty state's words, per tab (the web's). */
export function emptyCopy(filter: InboxFilter): { title: string; description: string } {
  if (filter === "unread") return { title: "No unread notifications", description: "New status updates will appear here." };
  return { title: "No notifications", description: "Uploads, Studio outputs and automation runs will appear here." };
}

/** What a screen reader says for a row: unread first, the title, the message, when. */
export function rowLabel(item: Pick<InboxItem, "title" | "message" | "read" | "created_at">, now: Date = new Date()): string {
  return `${item.read ? "" : "Unread. "}${item.title}. ${item.message}. ${formatTime(item.created_at, now)}`;
}
