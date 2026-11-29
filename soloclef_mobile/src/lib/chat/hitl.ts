// Approvals, questions and decisions (plan §2.3 "Approvals"): what the
// backend asks the person before a tool runs, as the web reads it
// (the website's features/chat-messages/hitl/types.ts, approval-cards/
// doom-loop-approval.tsx, questions/structured-question-contract.ts), and
// what the phone answers with (POST /threads/{id}/resume, typed from
// openapi.json). tests/web/chat.test.ts runs the web's own files against
// this one.
//
// An approval reaches the phone as a tool card whose result carries the
// interrupt (`__interrupt__: true`, the request(s), what may be decided);
// a bundle holds several action_requests and takes one decision each, in
// order (the resume protocol is positional). A decision made here is
// written on the card (`__decided__`) before /resume streams the rest; the
// server's tool output then marks it done (`__completed__`).
import { INFOGRAPHIC_STYLES as STUDIO_INFOGRAPHIC_STYLES } from "../studio/catalog";
import type { ResumeDecision } from "./request";
import type { ToolCallPart } from "./parts";

export type DecisionType = "approve" | "edit" | "reject" | "approve_always";

export interface InterruptActionRequest {
  name: string;
  args: Record<string, unknown>;
}

export interface InterruptReviewConfig {
  action_name: string;
  allowed_decisions: DecisionType[];
}

export interface InterruptResult<C extends Record<string, unknown> = Record<string, unknown>> {
  __interrupt__: true;
  __decided__?: DecisionType;
  __completed__?: boolean;
  action_requests: InterruptActionRequest[];
  review_configs: InterruptReviewConfig[];
  interrupt_type?: string;
  context?: C;
  message?: string;
}

export function isInterruptResult(result: unknown): result is InterruptResult {
  return typeof result === "object" && result !== null && "__interrupt__" in result && (result as InterruptResult).__interrupt__ === true;
}

/** The web's isDoomLoopInterrupt: a permission_ask whose context says the agent is stuck repeating itself. */
export function isDoomLoopInterrupt(result: unknown): boolean {
  if (!isInterruptResult(result)) return false;
  const ctx = (result.context ?? {}) as Record<string, unknown>;
  return ctx.permission === "doom_loop";
}

/** What the card may offer: the first review config's list, else Approve and Reject. */
export function allowedDecisions(result: InterruptResult): DecisionType[] {
  const list = result.review_configs?.[0]?.allowed_decisions;
  return Array.isArray(list) && list.length ? list : ["approve", "reject"];
}

/** The card's phase, from the markers on its result (the web's useHitlPhase at mount). */
export type HitlPhase = "pending" | "processing" | "complete" | "rejected";

export function phaseOf(result: { __decided__?: string | null; __completed__?: boolean }): HitlPhase {
  if (result.__decided__ === "reject") return "rejected";
  if (result.__decided__) return result.__completed__ ? "complete" : "processing";
  return "pending";
}

/** A processing card is shown done after this long even if the server never marked it: 30 s (the web's FALLBACK_TIMEOUT_MS). docs/limits.md, "Chat". */
export const HITL_COMPLETE_FALLBACK_MS = 30_000;

/** A decision on one action: the web's HitlDecision. */
export type HitlDecision = {
  type: DecisionType;
  message?: string;
  edited_action?: { name: string; args: Record<string, unknown> };
};

// ------------------------------------------------------------ structured questions

export type QuestionOption = { id: string; label: string; description?: string; preview_asset?: string };

export type Question = {
  id: string;
  prompt: string;
  input_type: "single_select" | "multi_select" | "free_text";
  presentation: "list" | "visual_cards";
  required: boolean;
  minimum_selections: number;
  maximum_selections: number;
  options: QuestionOption[];
};

export type StructuredQuestionData = {
  type: "structured_question";
  version: 1;
  title: string;
  message?: string;
  origin: { kind: "preset"; preset_id: string; preset_version: number };
  questions: Question[];
};

/** The infographic styles: the Studio's own list (lib/studio/catalog.ts), so the chat's question and the Studio offer the same looks. */
export const INFOGRAPHIC_STYLES = STUDIO_INFOGRAPHIC_STYLES;

/**
 * The pictures an option may show (the web's PREVIEW_ASSETS): an
 * infographic style's preview, a public file of the website
 * (/infographic-styles/<style>.webp), shown as a small thumb. Any other
 * preview_asset is dropped, as the web drops it: a removed style's picture
 * is no longer asked for.
 */
export const PREVIEW_ASSETS: Record<string, string> = Object.fromEntries(INFOGRAPHIC_STYLES.map((style) => [`infographic-style/${style}`, `/infographic-styles/${style}.webp`]));

/** At most this many questions in one card (`8`) and options in one question (`12`), as the web's contract cuts them. docs/limits.md, "Chat". */
export const MAX_QUESTIONS = 8;
export const MAX_OPTIONS = 12;

/** The web's parseStructuredQuestion, option for option. */
export function parseStructuredQuestion(value: Record<string, unknown>): StructuredQuestionData | null {
  if (value.type !== "structured_question" || value.version !== 1 || typeof value.title !== "string" || !value.origin || typeof value.origin !== "object" || !Array.isArray(value.questions)) return null;
  const origin = value.origin as Record<string, unknown>;
  if (origin.kind !== "preset" || typeof origin.preset_id !== "string" || typeof origin.preset_version !== "number") return null;
  const questions: Question[] = [];
  for (const raw of value.questions.slice(0, MAX_QUESTIONS)) {
    if (!raw || typeof raw !== "object") return null;
    const question = raw as Record<string, unknown>;
    if (typeof question.id !== "string" || typeof question.prompt !== "string" || !["single_select", "multi_select", "free_text"].includes(String(question.input_type))) return null;
    const options = Array.isArray(question.options)
      ? question.options.slice(0, MAX_OPTIONS).flatMap<QuestionOption>((rawOption) => {
          if (!rawOption || typeof rawOption !== "object") return [];
          const option = rawOption as Record<string, unknown>;
          if (typeof option.id !== "string" || typeof option.label !== "string") return [];
          return [
            {
              id: option.id,
              label: option.label,
              ...(typeof option.description === "string" ? { description: option.description } : {}),
              ...(typeof option.preview_asset === "string" && PREVIEW_ASSETS[option.preview_asset] ? { preview_asset: option.preview_asset } : {}),
            },
          ];
        })
      : [];
    questions.push({
      id: question.id,
      prompt: question.prompt,
      input_type: question.input_type as Question["input_type"],
      presentation: question.presentation === "visual_cards" ? "visual_cards" : "list",
      required: question.required !== false,
      minimum_selections: typeof question.minimum_selections === "number" ? question.minimum_selections : 1,
      maximum_selections: typeof question.maximum_selections === "number" ? question.maximum_selections : 1,
      options,
    });
  }
  return questions.length > 0
    ? {
        type: "structured_question",
        version: 1,
        title: value.title,
        ...(typeof value.message === "string" ? { message: value.message } : {}),
        origin: { kind: "preset", preset_id: origin.preset_id, preset_version: origin.preset_version },
        questions,
      }
    : null;
}

/** An approval the turn waits on, as the engine lists it (turnBuilder.ts PendingInterrupt). */
export type PendingLike = { interruptId: string; data: Record<string, unknown>; toolCallIds: string[] };

export function isStructuredQuestion(pending: PendingLike): boolean {
  return parseStructuredQuestion(pending.data) !== null;
}

/** What one question's answer is before the person touched it: "auto" when offered, else nothing (the web's initial state). */
export function initialAnswers(data: StructuredQuestionData): Record<string, string[] | string> {
  return Object.fromEntries(
    data.questions.map((question) => {
      if (question.input_type === "free_text") return [question.id, ""];
      const initial = question.options.find((option) => option.id === "auto");
      return [question.id, initial ? [initial.id] : []];
    }),
  );
}

/** Why a question's answer can't go yet, or null (the web's validateQuestion). */
export function questionProblem(question: Question, answer: string[] | string | undefined): string | null {
  const count = Array.isArray(answer) ? answer.length : String(answer ?? "").trim().length;
  if (question.required && count === 0) return `Answer “${question.prompt}” before continuing.`;
  if (Array.isArray(answer) && (answer.length < question.minimum_selections || answer.length > question.maximum_selections)) return `Choose the requested number of options for “${question.prompt}”.`;
  return null;
}

/** The answer sent to /resume: respond with every question's answer, or cancel (Skip). */
export function questionResponse(pending: PendingLike, data: StructuredQuestionData, answers: Record<string, string[] | string>, cancelled: boolean): ResumeDecision {
  const base = { preset_id: data.origin.preset_id, preset_version: data.origin.preset_version, tool_call_id: pending.interruptId };
  if (cancelled) return { type: "cancel", ...base } as ResumeDecision;
  return {
    type: "respond",
    ...base,
    answers: data.questions.map((question) => {
      const answer = answers[question.id];
      return question.input_type === "free_text" ? { question_id: question.id, text: String(answer ?? "").trim() } : { question_id: question.id, option_ids: Array.isArray(answer) ? answer : [] };
    }),
  } as ResumeDecision;
}

// ------------------------------------------------------------ decisions on the wire

/**
 * The decisions /resume takes, in the order of every pending card's
 * actions (the web's hitl-decision handler): one per tool card, each
 * carrying its approval's id (`tool_call_id`) so the server knows which
 * pause it answers. `decided` maps a tool card's id to its decision; a card
 * without one gets `fallback` (the chat's Approve-all or Reject-all).
 */
export function decisionsFor(pending: readonly PendingLike[], decided: ReadonlyMap<string, HitlDecision>, fallback: HitlDecision | null): ResumeDecision[] | null {
  const out: ResumeDecision[] = [];
  for (const p of pending) {
    if (isStructuredQuestion(p)) {
      const own = decided.get(p.interruptId);
      if (!own) return null;
      out.push(own as unknown as ResumeDecision);
      continue;
    }
    for (const id of p.toolCallIds) {
      const d = decided.get(id) ?? fallback;
      if (!d) return null;
      out.push({ ...d, tool_call_id: p.interruptId } as ResumeDecision);
    }
  }
  return out;
}

/** The card's own words for its tool, read from the interrupt (an MCP tool says its server). */
export function interruptWords(part: ToolCallPart): { mcpServer: string | null; description: string | null } {
  const r = part.result;
  if (!isInterruptResult(r)) return { mcpServer: null, description: null };
  const ctx = (r.context ?? {}) as Record<string, unknown>;
  return { mcpServer: typeof ctx.mcp_server === "string" ? ctx.mcp_server : null, description: typeof ctx.tool_description === "string" ? ctx.tool_description : null };
}
