// "Show timestamps" (plan §2.9 Appearance; §2.3 "timestamps"): under every
// message, when it was sent, as the web's showMessageTimestamps setting.
// Kept on this phone (lib/storage/prefs.ts), off by default; read by every
// message through one small store.
import { useEffect, useSyncExternalStore } from "react";

import { readPref, writePref } from "../../lib/storage/prefs";

const KEY = "show-timestamps";
let shown = false;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function loadTimestampsPref(): Promise<void> {
  if (loaded) return Promise.resolve();
  return readPref<boolean>(KEY).then((v) => {
    shown = v === true;
    loaded = true;
    emit();
  });
}

export function setShowTimestamps(value: boolean): void {
  shown = value;
  emit();
  void writePref(KEY, value);
}

export function useShowTimestamps(): boolean {
  useEffect(() => {
    void loadTimestampsPref();
  }, []);
  return useSyncExternalStore(subscribe, () => shown, () => false);
}

/** "Oct 9, 3:42 PM": the web's formatMessageTimestamp. */
export function formatMessageTimestamp(iso: string, locale?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return date.toLocaleDateString(locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
  } catch {
    return date.toISOString();
  }
}
