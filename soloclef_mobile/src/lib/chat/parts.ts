// One message model for the whole chat (plan §3.4): what the live stream
// builds (turnBuilder.ts) and what the server saved (GET /threads/{id}) are
// the same parts, so one renderer draws both and a turn that finished while
// the phone was away looks the same as one it watched. The parts are the
// web's (the website's lib/chat/streaming-state.ts ContentPart), which are
// also what the backend saves (AssistantContentBuilder).
import { parseActivityJournalPart, type ActivityData, type ActivityTimingData, type ActivityTimingProjection } from "./activities";
import { mentionsFromSaved, type MentionInfo } from "./mentions";

export type TextPart = { type: "text"; text: string };
export type ReasoningPart = {
  type: "reasoning";
  text: string;
  id?: string;
  status?: "running" | "completed" | "interrupted";
  startedAt?: string;
  completedAt?: string;
};
/** A line the server wrote instead of an answer ("No response was produced.", a stopped or failed turn). */
export type StatusPart = { type: "status"; code: "no_response" | "error" | "cancelled"; text: string; errorCode?: string };
export type ToolCallPart = {
  type: "tool-call";
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  result?: unknown;
  argsText?: string;
  langchainToolCallId?: string;
  metadata?: Record<string, unknown>;
  /** Saved rows only: the call never finished (the turn paused or stopped). */
  state?: string;
};
export type StepsPart = {
  type: "data-activities";
  data: { activities: ActivityData[]; timing?: ActivityTimingData; timingProjection?: ActivityTimingProjection };
};
/** An image the person attached to a question. */
export type ImagePart = { type: "image"; image: string };

export type ContentPart = TextPart | ReasoningPart | StatusPart | ToolCallPart | StepsPart | ImagePart;

export type ChatRole = "user" | "assistant" | "system";

export type ChatMessage = {
  /** `msg-<id>` once the server has it; `local-…` for the phone's own placeholder. */
  id: string;
  /** The server's id (`new_chat_messages.id`). */
  dbId?: number;
  role: ChatRole;
  parts: ContentPart[];
  createdAt: string;
  turnId?: string | null;
  /** Titles of the sources an @-mention named (the chips under a question). */
  mentions?: string[];
  /** The mentions themselves, to draw the chips in the question's text (lib/chat/mentions.ts). */
  mentionInfos?: MentionInfo[];
  /** The server's token usage for an answer (TokenUsageSummary), for the Details sheet. */
  usage?: unknown;
};

/** Saved part types the web never draws (the website's lib/chat/message-utils.ts HIDDEN_PERSISTED_PART_TYPES). */
export const HIDDEN_SAVED_PARTS = new Set(["mentioned-documents", "attachments", "data-thinking-steps", "thinking-steps"]);

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

/** One saved part into the model; null when it is hidden or unreadable. */
export function partFromSaved(raw: unknown): ContentPart | null {
  if (typeof raw === "string") return raw ? { type: "text", text: raw } : null;
  const p = record(raw);
  if (typeof p.type !== "string" || HIDDEN_SAVED_PARTS.has(p.type)) return null;
  switch (p.type) {
    case "text":
      return { type: "text", text: typeof p.text === "string" ? p.text : "" };
    case "reasoning":
      return {
        type: "reasoning",
        text: typeof p.text === "string" ? p.text : "",
        ...(typeof p.id === "string" ? { id: p.id } : {}),
        ...(p.status === "running" || p.status === "completed" || p.status === "interrupted" ? { status: p.status } : {}),
        ...(typeof p.startedAt === "string" ? { startedAt: p.startedAt } : {}),
        ...(typeof p.completedAt === "string" ? { completedAt: p.completedAt } : {}),
      };
    case "status": {
      const code = p.code === "error" || p.code === "cancelled" ? p.code : "no_response";
      return { type: "status", code, text: typeof p.text === "string" ? p.text : "No response was produced.", ...(typeof p.errorCode === "string" ? { errorCode: p.errorCode } : {}) };
    }
    case "tool-call":
      if (typeof p.toolName !== "string") return null;
      return {
        type: "tool-call",
        toolCallId: String(p.toolCallId ?? ""),
        toolName: p.toolName,
        args: record(p.args),
        ...(p.result !== undefined ? { result: p.result } : {}),
        ...(typeof p.argsText === "string" ? { argsText: p.argsText } : {}),
        ...(typeof p.langchainToolCallId === "string" ? { langchainToolCallId: p.langchainToolCallId } : {}),
        ...(p.metadata && typeof p.metadata === "object" ? { metadata: p.metadata as Record<string, unknown> } : {}),
        ...(typeof p.state === "string" ? { state: p.state } : {}),
      };
    case "data-activities":
    case "data": {
      const journal = parseActivityJournalPart(p);
      return journal ? { type: "data-activities", data: journal } : null;
    }
    case "image":
      return typeof p.image === "string" ? { type: "image", image: p.image } : null;
    default:
      // A part the app has no drawing for yet: left out, as the web's
      // renderer leaves out what it has no component for.
      return null;
  }
}

/** The @-mention chips a saved question carried. */
export function mentionsOf(content: unknown): string[] {
  if (!Array.isArray(content)) return [];
  for (const item of content) {
    const part = record(item);
    if (part.type === "mentioned-documents" && Array.isArray(part.documents)) {
      return part.documents.map((d) => record(d).title).filter((t): t is string => typeof t === "string");
    }
  }
  return [];
}

export type SavedMessage = {
  id: number;
  role: string;
  content: unknown;
  created_at: string;
  turn_id?: string | null;
  token_usage?: unknown;
};

/** A saved row (GET /threads/{id}) as the chat draws it. */
export function messageFromSaved(row: SavedMessage): ChatMessage {
  const content = row.content;
  const parts = Array.isArray(content) ? content.map(partFromSaved).filter((p): p is ContentPart => p !== null) : typeof content === "string" && content ? [{ type: "text" as const, text: content }] : [];
  const role: ChatRole = row.role === "user" || row.role === "system" ? row.role : "assistant";
  const mentions = mentionsOf(content);
  const mentionInfos = mentionsFromSaved(content);
  return {
    id: `msg-${row.id}`,
    dbId: row.id,
    role,
    parts,
    createdAt: row.created_at,
    turnId: row.turn_id ?? null,
    ...(mentions.length ? { mentions } : {}),
    ...(mentionInfos.length ? { mentionInfos } : {}),
    ...(row.token_usage ? { usage: row.token_usage } : {}),
  };
}

/** The answer's text, joined as it reads (Copy, the history sent with a question). */
export function answerText(parts: readonly ContentPart[]): string {
  return parts
    .filter((p): p is TextPart => p.type === "text")
    .map((p) => p.text)
    .join("");
}

/** The answer's text parts, each as written (Copy and Select text flatten them; the chips number across them). */
export function answerTexts(parts: readonly ContentPart[]): string[] {
  return parts.filter((p): p is TextPart => p.type === "text").map((p) => p.text);
}

/** Whether a message shows anything yet (the web's "has partial" rule). */
export function hasVisibleContent(parts: readonly ContentPart[]): boolean {
  return parts.some((p) => (p.type === "text" && p.text.trim().length > 0) || p.type === "reasoning" || p.type === "tool-call" || p.type === "status");
}

/** The step list of a message, if it has one. */
export function stepsOf(parts: readonly ContentPart[]): StepsPart | undefined {
  return parts.find((p): p is StepsPart => p.type === "data-activities");
}

/** The running clock of a message's steps, in ms at `nowMs` (the web's live projection). */
export function elapsedMs(steps: StepsPart | undefined, nowMs: number): number | null {
  const timing = steps?.data.timing;
  if (!timing) return null;
  const projection = steps?.data.timingProjection;
  if (timing.status === "running" && projection) return projection.baseDurationMs + Math.max(0, nowMs - projection.receivedAtPerformanceMs);
  return timing.activeDurationMs;
}
