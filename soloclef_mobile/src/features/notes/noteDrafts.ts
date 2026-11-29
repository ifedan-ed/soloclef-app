// The note being written, kept on the phone from half a second after each
// keystroke until the server has that text: a note edited offline, or with
// the app closed before its save went, opens again with every word (plan
// §3.3). One per account and note, in AsyncStorage ("sc:note-draft:…");
// removed when the server's copy matches, and all of them at sign-out
// (step 5, with the cache and the outbox).
import { onSignOut } from "../auth/signOutSteps";
import { readPref, removePrefs, writePref } from "../../lib/storage/prefs";
import { noteKey, type NoteRef } from "./noteRef";

/** A draft is written this long after the last keystroke: 500 ms. docs/limits.md, "Notes". */
export const DRAFT_SAVE_MS = 500;

export type Draft = {
  title: string;
  content: string;
  /** The server's version the edit started from (its updated_at). */
  base: string;
  at: number;
};

const prefKey = (accountId: string, ref: NoteRef) => `note-draft:${accountId}:${noteKey(ref)}`;

export function readDraft(accountId: string, ref: NoteRef): Promise<Draft | null> {
  return readPref<Draft>(prefKey(accountId, ref));
}

export function writeDraft(accountId: string, ref: NoteRef, draft: Draft): Promise<void> {
  return writePref(prefKey(accountId, ref), draft);
}

export function removeDraft(accountId: string, ref: NoteRef): Promise<void> {
  const key = prefKey(accountId, ref);
  return removePrefs((k) => k === key);
}

onSignOut("cache", () => removePrefs((k) => k.startsWith("note-draft:")));
