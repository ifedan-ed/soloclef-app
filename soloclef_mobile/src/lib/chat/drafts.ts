// What is typed in the question box is kept on the phone (plan §3.4
// "Drafts"): per account and chat, DRAFT_SAVE_MS after the last keystroke,
// so it survives the app being closed; an empty box removes it. Cleared at
// sign-out with the rest of the cache (features/auth/signOutSteps.ts, step
// 5). AsyncStorage through lib/storage/prefs.ts: nothing secret.
import { onSignOut } from "../../features/auth/signOutSteps";
import { readPref, removePrefs, writePref } from "../storage/prefs";

/** A draft is written this long after the last keystroke: 500 ms. docs/limits.md, "Chat". */
export const DRAFT_SAVE_MS = 500;

const key = (accountId: string, threadId: number) => `draft:${accountId}:${threadId}`;

export function loadDraft(accountId: string, threadId: number): Promise<string> {
  return readPref<string>(key(accountId, threadId)).then((v) => (typeof v === "string" ? v : ""));
}

export function saveDraft(accountId: string, threadId: number, text: string): Promise<void> {
  if (!text.trim()) return removePrefs((k) => k === key(accountId, threadId));
  return writePref(key(accountId, threadId), text);
}

/** Writes a chat's draft once typing stops; `flush` writes it now (on leaving). */
export function draftWriter(accountId: string, threadId: number, setTimer: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms), clearTimer: (h: unknown) => void = (h) => clearTimeout(h as ReturnType<typeof setTimeout>)) {
  let timer: unknown = null;
  let pending: string | null = null;
  const write = () => {
    timer = null;
    if (pending === null) return;
    const text = pending;
    pending = null;
    void saveDraft(accountId, threadId, text);
  };
  return {
    changed(text: string) {
      pending = text;
      if (timer !== null) clearTimer(timer);
      timer = setTimer(write, DRAFT_SAVE_MS);
    },
    flush() {
      if (timer !== null) clearTimer(timer);
      write();
    },
  };
}

/**
 * What goes back into the box after a question the server never took (the
 * web's failed-send-draft.ts draftToRestore, copied): its text only into an
 * empty box, so nothing typed since is lost.
 */
export function draftToRestore(composer: { isEmpty: boolean }, failed: { text: string }): { text: string | null } {
  return { text: composer.isEmpty && failed.text.trim() ? failed.text : null };
}

onSignOut("cache", () => removePrefs((k) => k.startsWith("draft:")));
