// A saved chat as the phone draws it: the rows of GET /threads/{id}, with
// a paused turn and the turn that resumed it shown as one answer, as the web
// does (the website's lib/chat/message-utils.ts,
// reconcileInterruptedAssistantMessages). The backend saves an approval's
// pause and the resumed turn as two assistant rows; without this the phone
// would show two answers to one question. tests/web/saved-thread.test.ts
// runs the web's function against this one.
import { createActivityJournalPart, extractActivityJournal, parseActivityJournalPart, type ActivityData, type ActivityTimingData, type ActivityTimingProjection } from "./activities";
import { messageFromSaved, type ChatMessage, type SavedMessage } from "./parts";

function isAssistant(msg: SavedMessage): boolean {
  return msg.role.toLowerCase() === "assistant";
}

/** A row with at least one tool call saved as `state: "aborted"`. */
function hasAbortedToolCall(msg: SavedMessage): boolean {
  if (!isAssistant(msg) || !Array.isArray(msg.content)) return false;
  return msg.content.some((part) => typeof part === "object" && part !== null && (part as { type?: string }).type === "tool-call" && (part as { state?: unknown }).state === "aborted");
}

function hasSalvageableContent(msg: SavedMessage): boolean {
  if (!isAssistant(msg) || !Array.isArray(msg.content)) return false;
  for (const part of msg.content) {
    if (parseActivityJournalPart(part)) return true;
    if (typeof part !== "object" || part === null) {
      if (typeof part === "string" && part.trim()) return true;
      continue;
    }
    const typed = part as { type?: unknown; text?: unknown; reasoning?: unknown; state?: unknown; result?: unknown };
    if (typed.type === "tool-call") {
      if (typed.state !== "aborted" || typed.result !== undefined) return true;
      continue;
    }
    if (typed.type === "text" || typed.type === "reasoning" || typed.type === "status") {
      const value = typed.text ?? typed.reasoning;
      if (typeof value === "string" && value.trim()) return true;
      continue;
    }
    // Unknown parts are kept; only a proven-empty aborted shell is dropped.
    return true;
  }
  return false;
}

function findResumeSuccessorIdx(messages: readonly SavedMessage[], idx: number, dropped: ReadonlySet<number>): number | null {
  for (let i = idx + 1; i < messages.length; i++) {
    if (dropped.has(i)) continue;
    const role = messages[i].role.toLowerCase();
    if (role === "user") return null;
    if (role === "assistant") return i;
  }
  return null;
}

function partitionContent(content: unknown): { activities: ActivityData[]; timing: ActivityTimingData | null; timingProjection: ActivityTimingProjection | null; others: unknown[] } {
  if (!Array.isArray(content)) return { activities: [], timing: null, timingProjection: null, others: [] };
  const journalParts: unknown[] = [];
  const others: unknown[] = [];
  for (const part of content) {
    if (parseActivityJournalPart(part)) journalParts.push(part);
    else others.push(part);
  }
  const journal = extractActivityJournal(journalParts);
  return { activities: [...journal.byId.values()], timing: journal.timing, timingProjection: journal.timingProjection, others };
}

function mergeInterruptedIntoResume(older: SavedMessage, newer: SavedMessage): SavedMessage {
  const olderParts = partitionContent(older.content);
  const newerParts = partitionContent(newer.content);
  const journal = extractActivityJournal([
    createActivityJournalPart(olderParts.activities, olderParts.timing, olderParts.timingProjection),
    createActivityJournalPart(newerParts.activities, newerParts.timing, newerParts.timingProjection),
  ]);
  const mergedContent: unknown[] = [];
  if (journal.byId.size > 0 || journal.timing) mergedContent.push(createActivityJournalPart(journal.byId.values(), journal.timing, journal.timingProjection));
  mergedContent.push(...olderParts.others, ...newerParts.others);
  return { ...newer, content: mergedContent };
}

/** Rows in time order; a paused turn folded into the turn that resumed it. */
export function reconcileInterruptedRows(messages: readonly SavedMessage[]): SavedMessage[] {
  const dropped = new Set<number>();
  const mergeInto = new Map<number, number[]>();
  for (let i = 0; i < messages.length; i++) {
    if (dropped.has(i)) continue;
    const msg = messages[i];
    if (!hasAbortedToolCall(msg)) continue;
    const successorIdx = findResumeSuccessorIdx(messages, i, dropped);
    if (successorIdx === null) continue;
    dropped.add(i);
    const inherited = mergeInto.get(i) ?? [];
    mergeInto.delete(i);
    const salvageable = hasSalvageableContent(msg);
    if (inherited.length > 0 || salvageable) {
      const list = mergeInto.get(successorIdx) ?? [];
      list.push(...inherited);
      if (salvageable) list.push(i);
      mergeInto.set(successorIdx, list);
    }
  }
  const result: SavedMessage[] = [];
  for (let i = 0; i < messages.length; i++) {
    if (dropped.has(i)) continue;
    const olderIdxs = mergeInto.get(i);
    if (olderIdxs && olderIdxs.length > 0) {
      let merged = messages[i];
      for (const olderIdx of [...olderIdxs].reverse()) merged = mergeInterruptedIntoResume(messages[olderIdx], merged);
      result.push(merged);
      continue;
    }
    result.push(messages[i]);
  }
  return result;
}

/** GET /threads/{id}'s rows as the chat's messages. */
export function threadMessages(rows: readonly SavedMessage[]): ChatMessage[] {
  return reconcileInterruptedRows(rows).map(messageFromSaved);
}
