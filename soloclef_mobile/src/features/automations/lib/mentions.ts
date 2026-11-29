// What a task's @mention is: one of the account's documents, folders or
// connectors (the web's MentionedDocumentInfo, atoms/chat/mentioned-documents
// .atom.ts). The task's text carries "@Title" for each; this is the structured
// side with the ids, sent as the step's params so the run scopes retrieval
// to them (builderSchema.ts, mentionParams).

export type Mention =
  | { id: number; title: string; kind: "doc"; document_type: string }
  | { id: number; title: string; kind: "folder" }
  | { id: number; title: string; kind: "connector"; connector_type: string; account_name: string };

export type MentionKind = Mention["kind"];

/** One key per mention, across kinds (a document and a folder may share an id). */
export function mentionKey(m: Pick<Mention, "id" | "kind">): string {
  return `${m.kind}:${m.id}`;
}

/** The chip's text in the task: "@Title". */
export function mentionToken(m: Pick<Mention, "title">): string {
  return `@${m.title}`;
}

/**
 * Removes a mention's "@Title" from the text when the mention is removed
 * (the first occurrence; the text around it keeps its spacing tidy).
 */
export function withoutMentionToken(text: string, m: Pick<Mention, "title">): string {
  const token = mentionToken(m);
  const index = text.indexOf(token);
  if (index === -1) return text;
  return (text.slice(0, index) + text.slice(index + token.length)).replace(/[ \t]{2,}/g, " ").replace(/^ /, "");
}

/** The "@query" being typed at the end of the text, if any: the picker opens on it. */
export function mentionQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at === -1) return null;
  // An @ in the middle of a word (an email address) is not a mention.
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (/\n/.test(query) || query.length > 60) return null;
  return { start: at, query };
}

/**
 * Where the caret is after an edit, read from the edit itself: the end of
 * what changed (what was typed or pasted, or where text was deleted). The
 * field's own selection event says the same when it comes, but it may come
 * after the change or not at all (a paste, the browser build), and the
 * @mention panel must open on the keystroke that typed "@".
 */
export function caretAfterEdit(prev: string, next: string): number {
  let start = 0;
  while (start < prev.length && start < next.length && prev[start] === next[start]) start++;
  let tail = 0;
  while (tail < prev.length - start && tail < next.length - start && prev[prev.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
  return next.length - tail;
}

/**
 * The "@query" the panel opens on: mentionQueryAt's, unless the "@…" before
 * the caret is a mention already picked (its "@Title" and whatever follows
 * it), so the panel closes once a match is chosen and stays closed while the
 * sentence goes on after it.
 */
export function openMentionQuery(text: string, caret: number, picked: readonly Pick<Mention, "title">[]): { start: number; query: string } | null {
  const hit = mentionQueryAt(text, caret);
  if (!hit) return null;
  const typed = text.slice(hit.start, caret);
  const isPicked = picked.some((m) => {
    const token = mentionToken(m);
    return typed === token || (typed.startsWith(token) && /\s/.test(typed.charAt(token.length)));
  });
  return isPicked ? null : hit;
}

/** The text with the typed "@query" replaced by the chosen mention's token and a space. */
export function insertMention(text: string, caret: number, m: Pick<Mention, "title">): { text: string; caret: number } {
  const hit = mentionQueryAt(text, caret);
  const start = hit ? hit.start : caret;
  const end = hit ? caret : caret;
  const token = `${mentionToken(m)} `;
  const next = text.slice(0, start) + token + text.slice(end);
  return { text: next, caret: start + token.length };
}

/** Mentions whose token is still in the text (one typed over or deleted is dropped). */
export function mentionsStillInText(text: string, mentions: readonly Mention[]): Mention[] {
  return mentions.filter((m) => text.includes(mentionToken(m)));
}
