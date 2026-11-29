// @ mentions in the question box (plan §2.3): a notebook's sources picked by
// name. The text keeps `@Title` where the mention sits, as the web's editor
// does (its chips are `@Title` in the text it sends), and the mention list
// is whatever of those is still in the text when Send is pressed; a saved
// question draws its chips back out of its text the same way (the web's
// lib/chat/parse-mention-segments.ts and mention-doc-key.ts, copied;
// tests/web/chat.test.ts runs the web's files against these).
import type { Mention } from "./request";

/** A mention as the server carries it (MentionedDocumentInfo): the app's Mention plus the kinds the web's picker can add outside a notebook. */
export type MentionInfo = { id: number; title: string; kind: "doc" | "folder" | "connector" | "thread"; document_type?: string; connector_type?: string; account_name?: string };

export type MentionSegment = { type: "text"; value: string; start: number } | { type: "mention"; doc: MentionInfo; start: number };

/**
 * A message's text as runs of words and mentions. Longer titles are matched
 * first, so `@Project Roadmap` is never taken for `@Project`.
 */
export function parseMentionSegments(text: string, docs: readonly MentionInfo[]): MentionSegment[] {
  if (text.length === 0) return [];
  if (docs.length === 0) return [{ type: "text", value: text, start: 0 }];
  const tokens = docs.map((doc) => ({ doc, token: `@${doc.title}` })).sort((a, b) => b.token.length - a.token.length);
  const segments: MentionSegment[] = [];
  let i = 0;
  let buffer = "";
  let bufferStart = 0;
  while (i < text.length) {
    const tokenMatch = tokens.find(({ token }) => text.startsWith(token, i));
    if (tokenMatch) {
      if (buffer) {
        segments.push({ type: "text", value: buffer, start: bufferStart });
        buffer = "";
      }
      segments.push({ type: "mention", doc: tokenMatch.doc, start: i });
      i += tokenMatch.token.length;
      bufferStart = i;
      continue;
    }
    if (!buffer) bufferStart = i;
    buffer += text[i];
    i += 1;
  }
  if (buffer) segments.push({ type: "text", value: buffer, start: bufferStart });
  return segments;
}

/** One key per mention: docs by their type, folders and threads by id, connectors by type and account. */
export function getMentionDocKey(doc: { id: number; document_type?: string | null; connector_type?: string | null; kind?: "doc" | "folder" | "connector" | "thread" }): string {
  const kind = doc.kind ?? "doc";
  if (kind === "folder") return `folder:${doc.id}`;
  if (kind === "thread") return `thread:${doc.id}`;
  if (kind === "connector") return `connector:${doc.connector_type ?? "UNKNOWN"}:${doc.id}`;
  return `doc:${doc.document_type ?? "UNKNOWN"}:${doc.id}`;
}

/** A notebook source as a mention (the web's NotebookSourcePicker sourceMention). */
export function sourceMention(source: { kind: string; target_id: number; title: string; document_type?: string | null }): Mention {
  return source.kind === "folder" ? { id: source.target_id, title: source.title, kind: "folder" } : { id: source.target_id, title: source.title, kind: "doc", document_type: source.document_type ?? "FILE" };
}

/**
 * The `@query` being typed at the end of the text (the panel opens for it),
 * or null. A space after the @ is still part of the query, as the web's
 * editor allows; a blank @ query shows every source. An @ that starts a
 * mention already picked is that mention (a chip in the web's editor), not
 * a query: typing on after it closes nothing and opens nothing.
 */
export function mentionTrigger(text: string, picked: readonly { title: string }[] = []): { start: number; query: string } | null {
  const at = text.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(text[at - 1])) return null;
  const query = text.slice(at + 1);
  if (query.includes("\n")) return null;
  if (picked.some((m) => query === m.title || query.startsWith(`${m.title} `))) return null;
  return { start: at, query };
}

/** The text with the trigger replaced by the mention's `@Title ` (the web's insertMentionChip). */
export function insertMention(text: string, trigger: { start: number }, mention: Mention): string {
  return `${text.slice(0, trigger.start)}@${mention.title} `;
}

/** The mentions that are still in the text when it is sent, in the order they appear, each once. */
export function mentionsInText(text: string, known: readonly Mention[]): Mention[] {
  const seen = new Set<string>();
  const out: Mention[] = [];
  for (const seg of parseMentionSegments(text, known)) {
    if (seg.type !== "mention") continue;
    const key = getMentionDocKey(seg.doc);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(seg.doc as Mention);
  }
  return out;
}

/** The chips a saved question carried (its `mentioned-documents` part), as mentions. */
export function mentionsFromSaved(content: unknown): MentionInfo[] {
  if (!Array.isArray(content)) return [];
  for (const item of content) {
    if (typeof item !== "object" || item === null) continue;
    const part = item as { type?: unknown; documents?: unknown };
    if (part.type !== "mentioned-documents" || !Array.isArray(part.documents)) continue;
    return part.documents.flatMap((d) => {
      const doc = d as Record<string, unknown>;
      if (typeof doc.id !== "number" || typeof doc.title !== "string") return [];
      const kind = doc.kind === "folder" || doc.kind === "connector" || doc.kind === "thread" ? doc.kind : "doc";
      return [{ id: doc.id, title: doc.title, kind, ...(typeof doc.document_type === "string" ? { document_type: doc.document_type } : {}), ...(typeof doc.connector_type === "string" ? { connector_type: doc.connector_type } : {}), ...(typeof doc.account_name === "string" ? { account_name: doc.account_name } : {}) } as MentionInfo];
    });
  }
  return [];
}
