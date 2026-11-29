// The upload queue as a screen reads it: the rows for one notebook, and the
// line above them ("Uploading 2 of 5 · 43%"). useSyncExternalStore, so the
// React Compiler never caches a stale list (AGENTS.md).
import { useEffect, useSyncExternalStore } from "react";

import { onLinked, onUploadsChange, uploads, type UploadItem } from "./uploadQueue";

let cache: { notebookId: number | undefined; items: UploadItem[]; source: UploadItem[] } | null = null;

function snapshotFor(notebookId: number | undefined): UploadItem[] {
  const all = uploads();
  if (cache && cache.notebookId === notebookId && cache.source === all) return cache.items;
  const list = uploads(notebookId);
  cache = { notebookId, items: list, source: all };
  return list;
}

export function useUploads(notebookId?: number): UploadItem[] {
  return useSyncExternalStore(onUploadsChange, () => snapshotFor(notebookId), () => snapshotFor(notebookId));
}

/** Runs `fn` with the notebook's id each time an upload of its is linked to it. */
export function useOnLinked(fn: (notebookId: number) => void): void {
  useEffect(() => onLinked(fn), [fn]);
}

/** "Uploading 2 of 5 · 43%" for a queue, or null when nothing is on its way. */
export function uploadsLine(list: readonly UploadItem[]): string | null {
  const open = list.filter((it) => it.status === "queued" || it.status === "uploading");
  if (!open.length) return null;
  const current = list.find((it) => it.status === "uploading");
  const doneCount = list.filter((it) => it.status === "done").length;
  const position = doneCount + 1;
  const total = doneCount + open.length;
  const pct = current && current.total > 0 ? Math.min(99, Math.round((current.sent / current.total) * 100)) : 0;
  return current ? `Uploading ${position} of ${total} · ${pct}%` : `Waiting to upload ${open.length === 1 ? "1 file" : `${open.length} files`}`;
}
