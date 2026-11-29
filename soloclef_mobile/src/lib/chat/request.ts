// The bodies of the three requests that start a turn, built the way the
// web's stream engine builds them (startNewChat, regenerateChat, resumeChat),
// typed from the server's own schemas (NewChatRequest, RegenerateRequest,
// ResumeRequest in openapi.json). A notebook's sources are pinned by the
// server from the thread, so nothing notebook-specific is sent; @-mentions
// narrow a turn to the sources picked. Nothing says whose the turn is: the
// server takes the account from the session and finds the thread under it.
// No pictures go with a question: the Go chat refuses them ("Images cannot
// be sent in chat in this version yet", internal/chat/requests.go).
import type { Schemas } from "../api/typed";
import { answerText, type ChatMessage } from "./parts";

export type NewChatBody = Schemas["NewChatRequest"];
export type RegenerateBody = Schemas["RegenerateRequest"];
export type ResumeBody = Schemas["ResumeRequest"];
export type ResumeDecision = ResumeBody["decisions"][number];

/** A source picked with @, as the web's mention chips carry it. */
export type Mention = { id: number; title: string; kind: "doc" | "folder"; document_type?: string };

export type TurnOptions = {
  mentions?: readonly Mention[];
  /**
   * The tools switched off in the Tools sheet: the one tools choice, kept on
   * this phone across messages (lib/chat/disabledTools.ts). The assistant
   * decides which of the rest a question needs; no message picks one, and
   * `preferred_tool` is never sent.
   */
  disabledTools?: readonly string[];
  /**
   * Pictures shown with the question on this phone (an older question asked
   * again keeps its own). They are never sent: the server refuses a turn
   * that carries any, and the + sheet offers none to attach.
   */
  images?: readonly { media_type: "image/png" | "image/jpeg" | "image/webp"; data: string }[];
};

// The backend's enum has "web" and "desktop"; the phone is neither desktop
// nor its local-folder mode, so it asks as the web does.
const CLIENT = { filesystem_mode: "cloud", client_platform: "web" } as const;

function mentionFields(mentions: readonly Mention[]) {
  const docs = mentions.filter((m) => m.kind === "doc").map((m) => m.id);
  const folders = mentions.filter((m) => m.kind === "folder").map((m) => m.id);
  return {
    ...(docs.length ? { mentioned_document_ids: docs } : {}),
    ...(folders.length ? { mentioned_folder_ids: folders } : {}),
    ...(mentions.length ? { mentioned_documents: mentions.map((m) => ({ id: m.id, title: m.title, kind: m.kind, ...(m.document_type ? { document_type: m.document_type } : {}) })) } : {}),
  };
}

/**
 * The phone's own IANA time zone ("Africa/Lagos"), sent with a new question
 * so the assistant drafts an automation's schedule in the person's zone
 * rather than the server's. Hermes' Intl.DateTimeFormat answers it. Null
 * when the phone gives none, and then none is sent: a guessed zone would put
 * every drafted schedule at the wrong hour, and the server refuses (422) a
 * zone it does not know.
 */
export function deviceTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === "string" && zone.trim() ? zone : null;
  } catch {
    return null;
  }
}

/** The conversation so far as the web sends it: each message's text, empty ones left out. */
export function historyOf(messages: readonly ChatMessage[]): { role: string; content: string }[] {
  return messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role, content: answerText(m.parts) }))
    .filter((m) => m.content.length > 0);
}

/**
 * A new question. The scope is the schema's required field; the server
 * offers a chat every tool not switched off whatever it says, so the phone
 * sends the notebook chat's own "documents" (the web's default).
 */
export function newChatBody(args: { threadId: number; query: string; history: readonly ChatMessage[]; timeZone?: string | null } & TurnOptions): NewChatBody {
  const { threadId, query, history, mentions = [], disabledTools = [], timeZone = null } = args;
  return {
    chat_id: threadId,
    user_query: query.trim(),
    retrieval_scope: "documents",
    ...CLIENT,
    messages: historyOf(history),
    ...mentionFields(mentions),
    ...(disabledTools.length ? { disabled_tools: [...disabledTools] } : {}),
    // The Go chat reads it for create_automation's schedules.
    ...(timeZone ? { time_zone: timeZone } : {}),
  } as NewChatBody;
}

/**
 * Regenerate (`editedQuery` null) or Edit: the question `fromMessageId`
 * names (a question, or an answer standing for its question) is asked again;
 * without it, the latest question, with the tools switched on now.
 */
export function regenerateBody(args: { fromMessageId?: number | null; editedQuery?: string | null; revertActions?: boolean } & TurnOptions): RegenerateBody {
  const { fromMessageId, editedQuery = null, revertActions, mentions = [], disabledTools = [] } = args;
  return { retrieval_scope: "documents",
    user_query: editedQuery,
    ...CLIENT,
    ...mentionFields(mentions),
    ...(disabledTools.length ? { disabled_tools: [...disabledTools] } : {}),
    ...(fromMessageId != null ? { from_message_id: fromMessageId, ...(revertActions ? { revert_actions: true } : {}) } : {}),
  } as RegenerateBody;
}

export function resumeBody(args: { decisions: readonly ResumeDecision[]; disabledTools?: readonly string[] }): ResumeBody {
  return { retrieval_scope: "documents",
    decisions: [...args.decisions],
    ...(args.disabledTools?.length ? { disabled_tools: [...args.disabledTools] } : {}),
    ...CLIENT,
  } as ResumeBody;
}
