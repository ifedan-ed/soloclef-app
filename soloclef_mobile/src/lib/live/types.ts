// Live data (docs/live.md): what changes on the server by itself (a source
// finishing indexing, a turn running in a notebook's chat, an automation's
// run) shows on the phone without a pull. One server-sent stream of change
// notices (GET /api/v1/events) says WHAT changed, never the rows: the app
// reads the rows again through the REST API (TanStack Query), so there is one
// copy of every row on the phone and one way it gets there.
//
// While the stream is not connected, the screen hooks poll the REST API at
// the web's rates, as they always have (docs/limits.md, "Polling"): that is
// the phone's documented behaviour for a dropped stream, not a fallback the
// app slips into unseen.

/**
 * How the change stream is doing, for the screen hooks and Report an issue:
 * - `connecting`: asked for, no `ready` frame yet;
 * - `connected`: `ready` received, changes arrive as they happen;
 * - `offline`: dropped, waiting to try again (`reason` says why);
 * - `stopped`: not wanted (signed out, the app in the background) or refused
 *   for good (403: not a session, so retrying would change nothing).
 */
export type LiveStatus = "connecting" | "connected" | "offline" | "stopped";

/** `reason` is always one of the app's own fixed sentences (lib/live/eventStream.ts), never server text: it travels in a report. */
export type LiveConnection = { status: LiveStatus; reason?: string };

/** The change types of the wire contract (docs/live.md). Anything else the server sends is ignored, so the server can add types first. */
export const CHANGE_TYPES = ["documents", "folders", "notebooks", "outputs", "notes", "inbox", "chats", "automations", "connectors"] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];

/**
 * One change notice. `id` is the changed row's id (a document, a thread, an
 * automation…) and `notebookId` its notebook; both optional, and only ever
 * used to narrow what is read again: without them, every query of the type is.
 */
export type Change = { type: ChangeType; id?: number; notebookId?: number };
