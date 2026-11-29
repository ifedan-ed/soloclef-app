// Whether something on the phone right now would be lost by a restart, read
// by updateOnReturn (lib/updates/updates.ts) before it puts in an update that
// arrived while the app was away. Nothing here knows what a stream or an
// upload is: each registers itself under its own key the moment it has
// something going and clears that key the moment it doesn't. What counts as
// busy (plan §7): a chat stream or rejoin, an upload, unsaved note edits, the
// outbox sending, an open builder or Generate sheet, an approval being
// edited, audio or video playing, a sign-in in progress.
const flags = new Set<string>();

export function setBusy(key: string, busy: boolean): void {
  if (busy) flags.add(key);
  else flags.delete(key);
}

export function isBusy(): boolean {
  return flags.size > 0;
}

/** What is busy now, for a test or a diagnostics line. */
export function busyKeys(): string[] {
  return Array.from(flags).sort();
}
