// Which cached reads a change notice makes stale (the wire contract's table,
// docs/live.md): change type, and its id or notebook when the notice names
// them, to the app's TanStack Query keys. Every key starts with the account
// (lib/api/queryKeys.ts: ["acct", accountId, ...]), so a pattern here is the
// rest of the key; the stream belongs to one account and only that
// account's keys are touched. Pure: tests/live-invalidation.test.ts.
//
// Invalidating marks a read stale and reads again only what a mounted screen
// shows (TanStack's default `refetchType: "active"`), so a wide pattern costs
// one request per screen in front, not one per cached key.
import type { Query } from "@tanstack/react-query";

import { CHANGE_TYPES, type Change } from "./types";

/** Any value in this place of the key (a notice without an id: every notebook's, every document's…). */
export const ANY: unique symbol = Symbol("any");
type Segment = string | number | typeof ANY;

/** The key after ["acct", accountId]; a prefix unless `exact` (then the key has exactly these parts). */
export type KeyPattern = { path: readonly Segment[]; exact?: boolean };

const prefix = (...path: Segment[]): KeyPattern => ({ path });
const exactly = (...path: Segment[]): KeyPattern => ({ path, exact: true });
/** The notice's id narrows the key when it has one; without it every row's key is read again. */
const one = (id: number | undefined): Segment => id ?? ANY;

/**
 * The keys one change makes stale. The key names are the screens' own (grep
 * the feature's queries file for each): a new screen that shows live data
 * adds its key here, and tests/live-invalidation.test.ts names each.
 */
export function patternsFor(change: Change): KeyPattern[] {
  switch (change.type) {
    case "documents":
      // A document changed (an upload, a note, a Studio-made document, a connector's file; created, renamed,
      // moved, deleted, or its indexing state): the notebook lists and details carry counts, a notebook's
      // sources are documents, a document's own reads (manifest, content, versions), the pickers that list
      // documents, and the notes lists (a note is a document; creating one sends only `documents`).
      return [
        prefix("notebooks"),
        exactly("notebook", ANY),
        prefix("notebook", ANY, "sources"),
        prefix("document", one(change.id)),
        prefix("document-titles"),
        prefix("mention-documents"),
        prefix("notes"),
        prefix("notebook", ANY, "notes"),
      ];
    case "folders":
      // The folder tree: the Library's folders and a notebook's sources (a source may be a folder).
      return [prefix("folders"), prefix("notebook", ANY, "sources")];
    case "notebooks":
      // Created, renamed (its automatic name too), deleted, pinned, or its sources added, removed or ticked.
      return [prefix("notebooks"), exactly("notebook", one(change.id)), prefix("notebook", one(change.id), "sources")];
    case "outputs":
      // A Studio output, a deliverable job (a video a chat tool makes), a podcast run or an artifact moved.
      return [
        prefix("notebook", one(change.notebookId), "outputs"),
        prefix("notebook", one(change.notebookId), "output"),
        prefix("deliverable-job"),
        prefix("artifact"),
      ];
    case "notes":
      // A note's text or title: the note itself (its editor shows a newer version only while nothing is
      // being edited here, features/notes/useNoteEditor.ts) and the lists that show its title.
      return [prefix("note", one(change.id)), prefix("notes"), prefix("notebook", ANY, "notes")];
    case "inbox":
      return [prefix("inbox"), prefix("inbox-unread")];
    case "chats":
      // A thread made, renamed, deleted, its messages saved, or a turn started or ended on it. The open
      // chat itself is the chat engine's (features/chat/chatStore.ts is told the same notice).
      return [prefix("notebook", one(change.notebookId), "threads"), prefix("thread", one(change.id))];
    case "automations":
      // An automation or one of its runs: the list, and its detail, runs and run pages (all under its key).
      return [prefix("automations"), prefix("automation", one(change.id))];
    case "connectors":
      // A connection added, removed, changed, or done syncing (its documents send `documents` too).
      return [
        prefix("connectors"),
        prefix("google-drive"),
        prefix("google-drive-connection"),
        prefix("nextcloud"),
        prefix("nextcloud-connection"),
        prefix("nextcloud-refreshable"),
        prefix("email-accounts"),
        prefix("jmap-accounts"),
        prefix("microsoft-mail"),
      ];
  }
}

/**
 * Every live key: what is read again when changes may have been missed (the
 * stream's `ready` with `resumed: false`, the app back in front).
 */
export const EVERY_LIVE_PATTERN: readonly KeyPattern[] = CHANGE_TYPES.flatMap((type) => patternsFor({ type }));

/** Whether `queryKey` is this account's and matches one of the patterns. */
export function matchesKey(queryKey: readonly unknown[], accountId: string, patterns: readonly KeyPattern[]): boolean {
  if (queryKey[0] !== "acct" || queryKey[1] !== accountId) return false;
  const rest = queryKey.slice(2);
  return patterns.some(({ path, exact }) => {
    if (rest.length < path.length || (exact && rest.length !== path.length)) return false;
    // Ids are numbers in some keys and strings in others (a note's route id): compared as text.
    return path.every((segment, i) => segment === ANY || String(rest[i]) === String(segment));
  });
}

/** One invalidateQueries filter for a whole batch of changes: one pass over the cache, not one per change. */
export function staleFilter(accountId: string, patterns: readonly KeyPattern[]): { predicate: (query: Pick<Query, "queryKey">) => boolean } {
  return { predicate: (query) => matchesKey(query.queryKey, accountId, patterns) };
}
