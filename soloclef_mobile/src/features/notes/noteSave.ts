// Saving a note through the outbox (plan §2.4, §3.3): 2 s after the last
// edit and on leaving the page, as the website autosaves (the server indexes
// a note once its saves pause, one delayed job per change). Offline the save waits
// on the phone, in order, and goes when the connection is back; the text is
// on the phone from 500 ms after each keystroke anyway (noteDrafts.ts).
//
// Until a save of this editing session has landed, it carries the outbox's
// check: if the note changed on the server since the version this edit
// started from, the save is not sent and the editor offers Keep mine or the
// other version (the outbox's CONFLICT). Nothing typed is ever dropped: a
// refused save keeps its text in the outbox's refused() list (More → Not
// saved), and the draft stays until the server has that text.
import { YOUR_SERVER } from "../../lib/appName/appName";
import { send, type Check } from "../../lib/outbox/outbox";
import { readPath, saveRequest } from "./noteApi";
import { noteKey, type NoteRef } from "./noteRef";

/** A note is saved this long after the last edit: 2 s. docs/limits.md, "Notes". */
export const AUTOSAVE_MS = 2000;

export function queueSave(ref: NoteRef, title: string, content: string, opts: { base: string; checked: boolean }) {
  const { method, path, body } = saveRequest(ref, title, content);
  const check: Check | undefined = opts.checked && opts.base ? { path: readPath(ref), updatedAt: opts.base } : undefined;
  return send(method, path, body, { key: noteKey(ref), label: "Save note", check });
}

/** The words a sent save carried, as the editor compares them. */
export function sentText(body: unknown): { title?: string; content?: string } {
  const b = (body ?? {}) as { title?: unknown; content?: unknown };
  const content = typeof b.content === "string" ? b.content : undefined;
  return { title: typeof b.title === "string" ? b.title : undefined, content };
}

export type SaveState = {
  autosave: boolean;
  dirty: boolean;
  queued: boolean;
  online: boolean;
  /** Online, but the server could not be reached on the last try. */
  troubled?: boolean;
  refusal: { status: number; reason: string } | null;
  conflictStatus: number;
};

export type SaveLine = { text: string; tone: "muted" | "warning" | "danger" | "success"; showSave: boolean };

/** The line under the title: where this note's text is. */
export function saveLine(s: SaveState): SaveLine {
  if (s.refusal?.status === s.conflictStatus) return { text: "Changed somewhere else while this phone had it", tone: "warning", showSave: false };
  if (s.refusal) return { text: `Not saved: ${s.refusal.reason}`, tone: "danger", showSave: false };
  if (s.queued && !s.online) return { text: `Saved on this phone. It goes to ${YOUR_SERVER} when you're back online.`, tone: "warning", showSave: false };
  if (s.queued && s.troubled) return { text: `Can't reach ${YOUR_SERVER} right now. Saved on this phone; trying again.`, tone: "warning", showSave: false };
  if (s.queued) return { text: "Saving…", tone: "muted", showSave: false };
  if (s.dirty && s.autosave) return { text: s.online ? "Saving…" : `Saved on this phone. It goes to ${YOUR_SERVER} when you're back online.`, tone: s.online ? "muted" : "warning", showSave: false };
  if (s.dirty) return { text: "Not saved yet. Your changes are kept on this phone.", tone: "warning", showSave: true };
  return { text: "Saved", tone: "success", showSave: false };
}
