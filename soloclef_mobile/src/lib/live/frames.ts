// The change stream's frames (docs/live.md, "The wire"), parsed from the JSON
// each `data:` line carries (lib/chat/sse.ts splits the text into frames).
// Pure: tests/live-stream.test.ts.
import { CHANGE_TYPES, type Change, type ChangeType } from "./types";

export type Frame = { kind: "ready"; resumed: boolean } | { kind: "change"; change: Change };

const TYPES: ReadonlySet<string> = new Set(CHANGE_TYPES);

/** An id the contract allows (a positive whole number); anything else is dropped, which only widens what is read again. */
const idOf = (value: unknown): number | undefined => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined);

/**
 * One frame's payload: `ready` (the first frame of every connection), a change
 * of a type the app knows, or null for anything else (an unknown type, a
 * payload that is not an object): the contract says unknown types are ignored.
 */
export function parseFrame(payload: unknown): Frame | null {
  if (!payload || typeof payload !== "object") return null;
  const body = payload as { type?: unknown; resumed?: unknown; id?: unknown; notebook_id?: unknown };
  if (body.type === "ready") return { kind: "ready", resumed: body.resumed === true };
  if (typeof body.type !== "string" || !TYPES.has(body.type)) return null;
  const change: Change = { type: body.type as ChangeType };
  const id = idOf(body.id);
  const notebookId = idOf(body.notebook_id);
  if (id !== undefined) change.id = id;
  if (notebookId !== undefined) change.notebookId = notebookId;
  return { kind: "change", change };
}

/** The same change twice in one batch is read again once (indexing a folder sends many `documents`). */
export function dedupe(changes: readonly Change[]): Change[] {
  const seen = new Map<string, Change>();
  for (const c of changes) seen.set(`${c.type}:${c.id ?? ""}:${c.notebookId ?? ""}`, c);
  return [...seen.values()];
}
