// A notebook still called "Untitled notebook" names itself in the background
// (the backend's app/notebooks/autoname) from its first ready source or its
// first question. These decide when the app looks again for the new name, so
// it appears without a reload and without polling for ever
// (tests/auto-title.test.ts). Where the chat
// engine streams the title (data-thread-title-update) the name arrives
// sooner; this is the fallback the plan asks for (§2.1).
import { useSyncExternalStore } from "react";

import type { Notebook, NotebookSource } from "../../lib/api/models";

/** How long to look for a new name after a source becomes ready or a turn ends: 45 s. docs/limits.md, "Polling". */
export const TITLE_WATCH_MS = 45_000;
/** While watching, the notebook is read again every 3 s. docs/limits.md, "Polling". */
export const WATCH_INTERVAL_MS = 3_000;
/** A name the server says is seconds away (title_pending) is looked for every 5 s. docs/limits.md, "Polling". */
export const PENDING_INTERVAL_MS = 5_000;

export interface TitleWatch {
  /** Stop looking after this time (ms since epoch). */
  until: number;
  /** The title when the watch began; a different one means the name arrived. */
  fromTitle: string;
}

type NamingFields = Pick<Notebook, "title" | "title_source" | "title_pending">;

export function readySourceCount(sources: readonly Pick<NotebookSource, "status">[] = []): number {
  return sources.filter((source) => source.status === "ready").length;
}

export function isAutoNamed(notebook: Pick<Notebook, "title_source"> | undefined): boolean {
  return notebook?.title_source === "auto";
}

/** Start watching for a new name, or null when the notebook will not rename itself. */
export function startTitleWatch(notebook: NamingFields | undefined, now: number = Date.now()): TitleWatch | null {
  if (!notebook || !isAutoNamed(notebook)) return null;
  return { until: now + TITLE_WATCH_MS, fromTitle: notebook.title };
}

/** The notebook page's refetch interval for the notebook itself. */
export function notebookRefetchInterval(notebook: NamingFields | undefined, watch: TitleWatch | null, now: number = Date.now()): number | false {
  if (!notebook || !isAutoNamed(notebook)) return false;
  if (watch && now < watch.until && notebook.title === watch.fromTitle) return WATCH_INTERVAL_MS;
  return notebook.title_pending ? PENDING_INTERVAL_MS : false;
}

/** The home list polls only while some notebook's name is seconds away. */
export function notebooksRefetchInterval(notebooks: readonly Pick<Notebook, "title_source" | "title_pending">[] | undefined): number | false {
  return notebooks?.some((notebook) => isAutoNamed(notebook) && notebook.title_pending) ? PENDING_INTERVAL_MS : false;
}

/** The list with this notebook's newer name and icon, or the same list if nothing changed. */
export function withNotebookName<T extends Pick<Notebook, "id" | "title" | "icon">>(
  list: T[] | undefined,
  notebook: Pick<Notebook, "id" | "title" | "icon" | "title_source" | "title_pending">,
): T[] | undefined {
  if (!list) return list;
  let changed = false;
  const next = list.map((item) => {
    if (item.id !== notebook.id) return item;
    if (item.title === notebook.title && item.icon === notebook.icon) return item;
    changed = true;
    return { ...item, title: notebook.title, icon: notebook.icon, title_source: notebook.title_source, title_pending: notebook.title_pending };
  });
  return changed ? next : list;
}

// The watches, one per notebook, kept outside React so any feature can start
// one: the Sources pane when a source becomes ready, the chat when a turn
// ends, from wherever they run.
const watches = new Map<number, TitleWatch>();
const listeners = new Set<() => void>();

/** Look for the notebook's new name for the next 45 s (nothing happens for a notebook that was renamed by hand). */
export function watchTitle(notebookId: number, notebook: NamingFields | undefined, now: number = Date.now()): void {
  const next = startTitleWatch(notebook, now);
  if (!next) return;
  watches.set(notebookId, next);
  listeners.forEach((fn) => fn());
}

export function titleWatchFor(notebookId: number): TitleWatch | null {
  return watches.get(notebookId) ?? null;
}

export function clearTitleWatches(): void {
  watches.clear();
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useTitleWatch(notebookId: number): TitleWatch | null {
  return useSyncExternalStore(subscribe, () => titleWatchFor(notebookId), () => null);
}
