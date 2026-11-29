// A small setting kept on this phone (lib/storage/prefs.ts) as a hook: every
// screen reading the same key sees the same value, and a change is written
// once. `undefined` while it is being read, so a switch never flashes its
// default before the kept value arrives.
import { useEffect, useSyncExternalStore } from "react";

import { readPref, writePref } from "./prefs";

const values = new Map<string, unknown>();
const loading = new Set<string>();
const listeners = new Map<string, Set<() => void>>();

function emit(key: string) {
  listeners.get(key)?.forEach((fn) => fn());
}

function subscribe(key: string, fn: () => void) {
  const set = listeners.get(key) ?? new Set<() => void>();
  set.add(fn);
  listeners.set(key, set);
  return () => {
    set.delete(fn);
  };
}

/** The kept value, or `fallback` when none was kept; `undefined` until read. */
export function usePref<T>(key: string, fallback: T): [T | undefined, (next: T) => void] {
  const value = useSyncExternalStore(
    (fn) => subscribe(key, fn),
    () => values.get(key) as T | undefined,
    () => undefined,
  );
  useEffect(() => {
    if (values.has(key) || loading.has(key)) return;
    loading.add(key);
    readPref<T>(key).then((kept) => {
      loading.delete(key);
      if (!values.has(key)) {
        values.set(key, kept ?? fallback);
        emit(key);
      }
    });
    // The fallback is a constant per key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = (next: T) => {
    values.set(key, next);
    emit(key);
    void writePref(key, next);
  };
  return [value, set];
}

/** Forget what was read (sign-out: the next account reads afresh). */
export function forgetPrefs(match: (key: string) => boolean): void {
  for (const key of Array.from(values.keys())) {
    if (match(key)) {
      values.delete(key);
      emit(key);
    }
  }
}
