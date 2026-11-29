// One 1-second clock for every running timer on screen (a turn's elapsed
// time in the working strip, a step's clock in the chat), so ten timers tick
// together and cost one interval. It runs only while something listens.
import { useSyncExternalStore } from "react";

/** The shared clock's tick: 1 s. docs/limits.md, "Interface". */
export const TICK_MS = 1000;

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let now = Date.now();

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach((l) => l());
    }, TICK_MS);
  }
  return () => {
    listeners.delete(fn);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Epoch ms, updated once a second while the caller is mounted. */
export function useSecondClock(): number {
  return useSyncExternalStore(subscribe, () => now, () => now);
}

/** "0:42", "12:05", "1:02:09". */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
