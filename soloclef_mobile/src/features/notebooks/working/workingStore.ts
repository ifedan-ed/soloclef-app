// What is going on in each notebook right now, for the working strip across
// every pane (plan §1): an answer being written, a Studio output being made,
// an upload, a research run. Each feature puts its own item in under its own
// key and takes it out when done; the strip shows the most pressing one.
import { useSyncExternalStore } from "react";

export type WorkKind = "answer" | "research" | "upload" | "output";

export type WorkItem = {
  key: string;
  kind: WorkKind;
  /** What it is: "Answer being written", "Audio Overview". */
  label: string;
  /** What stage it is at, in words ("Rendering · 40%", "Queued"). */
  status?: string;
  /** Epoch ms, for a running clock. */
  startedAt?: number;
  /** Stop, when it can be stopped from the strip (an answer). */
  stop?: () => void;
  /** Stop was pressed: "Stopping…", and pressing it again sends nothing. */
  stopping?: boolean;
};

const byNotebook = new Map<number, WorkItem[]>();
const listeners = new Set<() => void>();
const EMPTY: WorkItem[] = [];

function emit() {
  listeners.forEach((fn) => fn());
}

/** Put in (or replace) the items of one source (`group`: "outputs", "chat"...) for a notebook. */
export function setWork(notebookId: number, group: string, items: WorkItem[]): void {
  const others = (byNotebook.get(notebookId) ?? EMPTY).filter((i) => !i.key.startsWith(`${group}:`));
  const next = [...others, ...items.map((i) => ({ ...i, key: `${group}:${i.key}` }))];
  const before = byNotebook.get(notebookId) ?? EMPTY;
  if (sameItems(before, next)) return;
  if (next.length) byNotebook.set(notebookId, next);
  else byNotebook.delete(notebookId);
  emit();
}

function sameItems(a: WorkItem[], b: WorkItem[]): boolean {
  return a.length === b.length && a.every((x, i) => x.key === b[i].key && x.label === b[i].label && x.status === b[i].status && x.stopping === b[i].stopping && x.startedAt === b[i].startedAt);
}

export function clearAllWork(): void {
  byNotebook.clear();
  emit();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** What is going on in a notebook now. */
export function workFor(notebookId: number): WorkItem[] {
  return byNotebook.get(notebookId) ?? EMPTY;
}

export function useWork(notebookId: number): WorkItem[] {
  return useSyncExternalStore(subscribe, () => workFor(notebookId), () => EMPTY);
}

const RANK: Record<WorkKind, number> = { answer: 0, research: 1, upload: 2, output: 3 };

/** The one the strip shows: an answer first, then research, uploads, outputs; of a kind, the one started first. */
export function headline(items: readonly WorkItem[]): WorkItem | null {
  if (!items.length) return null;
  return [...items].sort((a, b) => RANK[a.kind] - RANK[b.kind] || (a.startedAt ?? 0) - (b.startedAt ?? 0))[0];
}
