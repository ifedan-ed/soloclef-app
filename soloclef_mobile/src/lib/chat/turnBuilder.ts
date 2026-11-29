// Builds one answer from the chat stream's events: the parts the chat draws
// (parts.ts) plus what the turn said about itself (TurnMeta: its ids, its
// status, approvals it asked for, what it changed). The rules are the web's,
// one for one (the website's lib/chat/stream-pipeline.ts
// processSharedStreamEvent, streaming-state.ts, and the stream engine's
// data-interrupt-request case), so the same stream gives the same answer on
// both: tests/golden-streams.test.ts replays the streams recorded from the
// real backend through the web's code and this one and compares them.
//
// Unlike the web's, `apply` never throws: an `error` event is recorded in
// meta.error and the engine decides what the person sees.
import { createActivityJournalPart, mergeActivity, mergeActivityTiming, parseActivityData, parseActivityJournalPart, sortActivities, type ActivityData, type ActivityTimingData, type ActivityTimingProjection } from "./activities";
import { HANDLED, type HandledEvent, isHandled } from "./events";
import type { ContentPart, StepsPart, ToolCallPart } from "./parts";

export type TurnStatus = "idle" | "busy" | "cancelling";

export type PendingInterrupt = {
  /** What /resume addresses: the specialist's tool_call_id, else the pause's interrupt_id. */
  interruptId: string;
  /** The data-interrupt-request payload (action_requests, review_configs, interrupt_type, …). */
  data: Record<string, unknown>;
  /** The tool cards this approval belongs to, in action_requests order (decisions[i] ↔ cards[i]). */
  toolCallIds: string[];
};

export type ActionLogEntry = {
  id: number;
  lc_tool_call_id: string | null;
  chat_turn_id: string | null;
  tool_name: string;
  reversible: boolean;
  error: boolean;
  created_at?: string | null;
};

export type TurnMeta = {
  /** `start.messageId`: the stream's own id for this answer. */
  streamMessageId?: string;
  turnId?: string;
  userMessageId?: number;
  assistantMessageId?: number;
  /** The last data-turn-status. */
  status?: TurnStatus;
  usage?: Record<string, unknown>;
  /** A generation hit its output-token cap (data-token-usage.truncated). */
  truncated: boolean;
  title?: { threadId: number; title: string };
  interrupts: PendingInterrupt[];
  actions: Map<number, ActionLogEntry>;
  documents: Record<string, unknown>[];
  revert?: Record<string, unknown>;
  followUps: string[];
  notes: { text: string; type: string }[];
  subagents: Map<string, Record<string, unknown>>;
  sources: Record<string, unknown>[];
  /** `finish` arrived: the turn ended and the server saved it. */
  finished: boolean;
  error?: { message: string; code?: string };
};

type Event = { type?: unknown; [key: string]: unknown };

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/** The ms clock the steps' running time is anchored to (the web uses performance.now()). */
export type Clock = () => number;

const defaultClock: Clock = () => (typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now());

export class TurnBuilder {
  // The web's ContentPartsState, field for field.
  private parts: ContentPart[] = [];
  private currentText = -1;
  private currentReasoning = -1;
  private currentReasoningId?: string;
  private currentReasoningStartedAt?: string;
  private toolIndex = new Map<string, number>();
  private activities = new Map<string, ActivityData>();
  private activityTiming?: ActivityTimingData;
  private activityTimingProjection?: ActivityTimingProjection;
  private version = 0;
  readonly meta: TurnMeta = { truncated: false, interrupts: [], actions: new Map(), documents: [], followUps: [], notes: [], subagents: new Map(), sources: [], finished: false };

  constructor(private readonly clock: Clock = defaultClock) {}

  /** A builder that goes on from parts already shown (a resumed turn continues its paused answer, as the web's resumeChat seeds it). */
  static continuing(parts: readonly ContentPart[], clock?: Clock): TurnBuilder {
    const b = new TurnBuilder(clock);
    for (const p of parts) {
      if (p.type === "text") {
        b.parts.push({ type: "text", text: p.text });
        b.currentText = b.parts.length - 1;
      } else if (p.type === "reasoning") {
        b.parts.push({ ...p });
        b.currentText = -1;
      } else if (p.type === "tool-call") {
        b.toolIndex.set(p.toolCallId, b.parts.length);
        b.parts.push({ ...p });
        b.currentText = -1;
      } else if (p.type === "data-activities") {
        const journal = parseActivityJournalPart(p);
        if (!journal) continue;
        for (const a of journal.activities) b.activities.set(a.id, a);
        if (journal.timing) b.activityTiming = journal.timing;
        if (journal.timingProjection) b.activityTimingProjection = journal.timingProjection;
        b.parts.push({ type: "data-activities", data: journal });
      }
    }
    return b;
  }

  /** Bumped on every visible change; the engine redraws when it moves. */
  get changes(): number {
    return this.version;
  }

  /** Apply one event; true when what the chat shows changed. */
  apply(raw: unknown): boolean {
    const event = record(raw) as Event;
    const type = event.type;
    if (!isHandled(type)) return false;
    const changed = this.handle(type, event);
    if (changed) this.version += 1;
    return changed;
  }

  private handle(type: HandledEvent, e: Event): boolean {
    switch (type) {
      case "start":
        this.meta.streamMessageId = str(e.messageId);
        return false;
      case "start-step":
      case "finish-step":
        return false;
      case "finish":
        this.meta.finished = true;
        return false;
      case "text-start":
      case "text-end":
        // The web ignores both: text deltas open and close text parts themselves.
        return false;
      case "text-delta":
        this.appendText(String(e.delta ?? ""));
        return true;
      case "reasoning-start":
        this.startReasoning(String(e.id ?? ""), str(e.startedAt));
        return true;
      case "reasoning-delta":
        this.appendReasoning(String(e.delta ?? ""));
        return true;
      case "reasoning-end":
        this.endReasoning(str(e.id), str(e.completedAt));
        return true;
      case "tool-input-start":
        this.addToolCall(String(e.toolCallId), String(e.toolName ?? "tool"), {}, false, str(e.langchainToolCallId), e.metadata as Record<string, unknown> | undefined);
        return true;
      case "tool-input-delta":
        this.appendToolInputDelta(String(e.toolCallId), String(e.inputTextDelta ?? ""));
        return true;
      case "tool-input-available": {
        const id = String(e.toolCallId);
        const input = (e.input as Record<string, unknown> | undefined) ?? {};
        const finalArgsText = JSON.stringify(input, null, 2);
        if (this.toolIndex.has(id)) {
          this.updateToolCall(id, { args: input, argsText: finalArgsText, langchainToolCallId: str(e.langchainToolCallId), metadata: e.metadata as Record<string, unknown> | undefined });
        } else {
          this.addToolCall(id, String(e.toolName ?? "tool"), input, false, str(e.langchainToolCallId), e.metadata as Record<string, unknown> | undefined);
          this.updateToolCall(id, { argsText: finalArgsText });
        }
        return true;
      }
      case "tool-output-available":
        this.updateToolCall(String(e.toolCallId), { result: e.output, langchainToolCallId: str(e.langchainToolCallId), metadata: e.metadata as Record<string, unknown> | undefined });
        this.markInterruptsCompleted();
        return true;
      case "source-url":
      case "source-document":
      case "file":
        this.meta.sources.push({ ...e });
        return false;
      case "data-activity":
        return this.upsertActivity(e.data);
      case "data-activity-timing":
        return this.upsertActivityTiming(e.data, this.clock());
      case "data-activities": {
        const journal = parseActivityJournalPart(e);
        if (!journal) return false;
        let changed = false;
        for (const a of journal.activities) changed = this.upsertActivity(a) || changed;
        if (journal.timing) changed = this.upsertActivityTiming(journal.timing, this.clock()) || changed;
        return changed;
      }
      case "data-subagent-start":
      case "data-subagent-finish":
      case "data-subagent-error": {
        const d = record(e.data);
        const id = str(d.subagent_run_id);
        if (id) this.meta.subagents.set(id, { ...(this.meta.subagents.get(id) ?? {}), ...d, event: type.slice("data-subagent-".length) });
        return false;
      }
      case "data-turn-info": {
        const turnId = str(record(e.data).chat_turn_id);
        if (turnId) this.meta.turnId = turnId;
        return false;
      }
      case "data-turn-status": {
        const status = record(e.data).status;
        if (status === "idle" || status === "busy" || status === "cancelling") this.meta.status = status;
        return false;
      }
      case "data-user-message-id": {
        const d = record(e.data);
        const id = Number(d.message_id);
        if (Number.isFinite(id)) this.meta.userMessageId = id;
        if (str(d.turn_id)) this.meta.turnId = str(d.turn_id);
        return false;
      }
      case "data-assistant-message-id": {
        const d = record(e.data);
        const id = Number(d.message_id);
        if (Number.isFinite(id)) this.meta.assistantMessageId = id;
        if (str(d.turn_id)) this.meta.turnId = str(d.turn_id);
        return false;
      }
      case "data-token-usage": {
        const d = record(e.data);
        this.meta.usage = d;
        if (d.truncated) this.meta.truncated = true;
        return false;
      }
      case "data-thread-title-update": {
        const d = record(e.data);
        if (typeof d.title === "string" && d.title && typeof d.threadId === "number") this.meta.title = { threadId: d.threadId, title: d.title };
        return false;
      }
      case "data-interrupt-request":
        this.interrupt(record(e.data));
        return true;
      case "data-action-log": {
        const d = record(e.data);
        if (typeof d.id === "number") this.meta.actions.set(d.id, d as unknown as ActionLogEntry);
        return false;
      }
      case "data-action-log-updated": {
        const d = record(e.data);
        const known = typeof d.id === "number" ? this.meta.actions.get(d.id) : undefined;
        if (known && typeof d.reversible === "boolean") known.reversible = d.reversible;
        return false;
      }
      case "data-revert-results":
        this.meta.revert = record(e.data);
        return false;
      case "data-documents-updated": {
        const doc = record(record(e.data).document);
        if (doc.id !== undefined && !this.meta.documents.some((d) => d.id === doc.id)) this.meta.documents.push(doc);
        return false;
      }
      case "data-further-questions": {
        const qs = record(e.data).questions;
        if (Array.isArray(qs)) this.meta.followUps = qs.filter((q): q is string => typeof q === "string");
        return false;
      }
      case "data-terminal-info": {
        const d = record(e.data);
        if (typeof d.text === "string") this.meta.notes.push({ text: d.text, type: typeof d.type === "string" ? d.type : "info" });
        return false;
      }
      case "error":
        this.meta.error = { message: str(e.message) ?? "The answer could not be completed.", ...(str(e.errorCode) ? { code: str(e.errorCode) } : {}) };
        return false;
      default: {
        // Every HANDLED name has a case above; a new one fails `tsc` here.
        const unhandled: never = type;
        return unhandled;
      }
    }
  }

  // ---------------------------------------------------------- the web's rules
  private appendText(delta: string): void {
    if (this.currentReasoning >= 0) this.currentReasoning = -1;
    const part = this.parts[this.currentText];
    if (this.currentText >= 0 && part?.type === "text") part.text += delta;
    else {
      this.parts.push({ type: "text", text: delta });
      this.currentText = this.parts.length - 1;
    }
  }

  private appendReasoning(delta: string): void {
    if (this.currentText >= 0) this.currentText = -1;
    const part = this.parts[this.currentReasoning];
    if (this.currentReasoning >= 0 && part?.type === "reasoning") part.text += delta;
    else {
      this.parts.push({ type: "reasoning", text: delta, id: this.currentReasoningId, status: "running", startedAt: this.currentReasoningStartedAt });
      this.currentReasoning = this.parts.length - 1;
    }
  }

  private startReasoning(id: string, startedAt?: string): void {
    this.currentText = -1;
    this.currentReasoning = -1;
    this.currentReasoningId = id;
    this.currentReasoningStartedAt = startedAt ?? new Date().toISOString();
  }

  private endReasoning(id?: string, completedAt?: string): void {
    const current = this.parts[this.currentReasoning];
    if (current?.type === "reasoning" && (!id || !current.id || current.id === id)) {
      current.status = "completed";
      current.completedAt = completedAt ?? new Date().toISOString();
    }
    this.currentReasoning = -1;
    this.currentReasoningId = undefined;
    this.currentReasoningStartedAt = undefined;
  }

  private addToolCall(toolCallId: string, toolName: string, args: Record<string, unknown>, _force = false, langchainToolCallId?: string, metadata?: Record<string, unknown>): void {
    // Every tool gets a card (the web's TOOLS_WITH_UI_ALL); an unknown tool gets the generic one.
    const relayMeta: Record<string, unknown> = {};
    mergeToolPartMetadata(relayMeta, metadata);
    this.parts.push({
      type: "tool-call",
      toolCallId,
      toolName,
      args,
      ...(langchainToolCallId ? { langchainToolCallId } : {}),
      ...(Object.keys(relayMeta).length > 0 ? { metadata: relayMeta } : {}),
    });
    this.toolIndex.set(toolCallId, this.parts.length - 1);
    this.currentText = -1;
    this.currentReasoning = -1;
  }

  private tool(toolCallId: string): ToolCallPart | undefined {
    const index = this.toolIndex.get(toolCallId);
    const part = index === undefined ? undefined : this.parts[index];
    return part?.type === "tool-call" ? part : undefined;
  }

  private updateToolCall(toolCallId: string, update: { args?: Record<string, unknown>; argsText?: string; result?: unknown; langchainToolCallId?: string; metadata?: Record<string, unknown> }): void {
    const tc = this.tool(toolCallId);
    if (!tc) return;
    if (update.args) tc.args = update.args;
    if (update.argsText !== undefined) tc.argsText = update.argsText;
    if (update.result !== undefined) tc.result = update.result;
    if (update.langchainToolCallId && !tc.langchainToolCallId) tc.langchainToolCallId = update.langchainToolCallId;
    if (update.metadata && Object.keys(update.metadata).length > 0) {
      const md = (tc.metadata ?? {}) as Record<string, unknown>;
      mergeToolPartMetadata(md, update.metadata);
      tc.metadata = md;
    }
  }

  private appendToolInputDelta(toolCallId: string, delta: string): void {
    const tc = this.tool(toolCallId);
    if (tc) tc.argsText = (tc.argsText ?? "") + delta;
  }

  /** After a tool produced output, an approval already decided on is done (the card stops shimmering). */
  private markInterruptsCompleted(): void {
    for (const part of this.parts) {
      if (part.type !== "tool-call" || typeof part.result !== "object" || part.result === null) continue;
      const r = part.result as Record<string, unknown>;
      if (r.__interrupt__ === true && r.__decided__ && !r.__completed__) part.result = { ...r, __completed__: true };
    }
  }

  private journalPart(): StepsPart {
    return createActivityJournalPart(sortActivities(this.activities.values()), this.activityTiming, this.activityTimingProjection);
  }

  /** The step list sits first in the answer; putting it there moves every index along. */
  private putJournal(): void {
    const existing = this.parts.findIndex((p) => p.type === "data-activities");
    if (existing >= 0) {
      this.parts[existing] = this.journalPart();
      return;
    }
    this.parts.unshift(this.journalPart());
    if (this.currentText >= 0) this.currentText += 1;
    if (this.currentReasoning >= 0) this.currentReasoning += 1;
    for (const [id, idx] of this.toolIndex) this.toolIndex.set(id, idx + 1);
  }

  private upsertActivity(value: unknown): boolean {
    const activity = parseActivityData(value);
    if (!activity) return false;
    const current = this.activities.get(activity.id);
    const merged = mergeActivity(current, activity);
    if (!merged || (current && JSON.stringify(current) === JSON.stringify(merged))) return false;
    this.activities.set(merged.id, merged);
    this.putJournal();
    return true;
  }

  private upsertActivityTiming(value: unknown, receivedAt: number): boolean {
    const current = this.activityTiming;
    const timing = mergeActivityTiming(current, value);
    if (!timing || timing === current) return false;
    if (current?.status === timing.status && current.activeDurationMs === timing.activeDurationMs) return false;
    this.activityTiming = timing;
    this.activityTimingProjection = timing.status === "running" ? { baseDurationMs: timing.activeDurationMs, receivedAtPerformanceMs: receivedAt } : undefined;
    this.putJournal();
    return true;
  }

  /** The approval card: on the matching tool card, or on a card of its own (the website's stream engine). */
  private interrupt(data: Record<string, unknown>): void {
    const actionRequests = (Array.isArray(data.action_requests) ? data.action_requests : []) as { name: string; args: Record<string, unknown> }[];
    const paired = pairBundleToolCallIds(this.toolIndex, this.parts, actionRequests);
    const toolCallIds: string[] = [];
    actionRequests.forEach((action, i) => {
      let target = paired[i];
      if (!target) {
        target = freshSynthToolCallId(this.toolIndex, action.name, i);
        this.addToolCall(target, action.name, action.args ?? {}, true);
      }
      this.updateToolCall(target, { result: { __interrupt__: true, ...data } });
      toolCallIds.push(target);
    });
    const interruptId = String(data.tool_call_id ?? data.interrupt_id ?? "");
    if (!interruptId) return;
    if (data.type === "structured_question" && toolCallIds.length === 0) toolCallIds.push(interruptId);
    this.meta.interrupts = [...this.meta.interrupts.filter((p) => p.interruptId !== interruptId), { interruptId, data, toolCallIds }];
  }

  /** Mark the cards of an approval with what was decided, before /resume streams the rest (the web's resumeChat). */
  decide(toolCallIds: readonly string[], decisions: readonly { type: string; edited_action?: { args?: Record<string, unknown> } | null }[]): void {
    if (decisions.length !== toolCallIds.length) return;
    toolCallIds.forEach((id, i) => {
      const tc = this.tool(id);
      const d = decisions[i];
      if (!tc || typeof tc.result !== "object" || tc.result === null || !("__interrupt__" in (tc.result as object))) return;
      if (d.type === "edit" && d.edited_action?.args) {
        tc.args = { ...tc.args, ...d.edited_action.args };
        tc.argsText = JSON.stringify(tc.args, null, 2);
      }
      tc.result = { ...(tc.result as Record<string, unknown>), __decided__: d.type };
    });
    this.version += 1;
  }

  /** What the chat draws now: the web's buildContentForUI (empty text and reasoning left out). */
  content(): ContentPart[] {
    const shown = this.parts.filter((p) => {
      if (p.type === "text" || p.type === "reasoning" || p.type === "status") return p.text.length > 0;
      return p.type === "tool-call" || p.type === "data-activities";
    });
    return shown.map((p) => clonePart(p));
  }
}

function clonePart(p: ContentPart): ContentPart {
  if (p.type === "tool-call") return { ...p, args: { ...p.args }, ...(p.metadata ? { metadata: { ...p.metadata } } : {}) };
  if (p.type === "data-activities") return { type: "data-activities", data: { ...p.data, activities: [...p.data.activities] } };
  return { ...p };
}

/** Shallow-merge relay metadata; keys already set stay (the web's mergeToolPartMetadata). */
function mergeToolPartMetadata(into: Record<string, unknown>, incoming: Record<string, unknown> | undefined): void {
  if (!incoming) return;
  for (const [k, v] of Object.entries(incoming)) {
    if (k === "__proto__" || k === "constructor") continue;
    if (!(k in into)) into[k] = v;
  }
}

/** the website's lib/chat/stream-engine/helpers.ts freshSynthToolCallId. */
export function freshSynthToolCallId(toolCallIndices: Map<string, number>, toolName: string, index: number): string {
  const base = `interrupt-${toolName}-${index}`;
  if (!toolCallIndices.has(base)) return base;
  let n = 1;
  while (toolCallIndices.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** the website's lib/chat/stream-engine/helpers.ts pairBundleToolCallIds. */
export function pairBundleToolCallIds(toolCallIndices: Map<string, number>, contentParts: readonly { type: string; toolName?: string; result?: unknown }[], actionRequests: readonly { name: string }[]): (string | null)[] {
  const claimed = new Set<string>();
  return actionRequests.map((action) => {
    for (const [tcId, idx] of toolCallIndices) {
      if (claimed.has(tcId)) continue;
      const part = contentParts[idx];
      if (!part || part.type !== "tool-call" || part.toolName !== action.name) continue;
      const result = part.result as Record<string, unknown> | undefined | null;
      if (result == null || (result.__interrupt__ === true && !result.__decided__)) {
        claimed.add(tcId);
        return tcId;
      }
    }
    return null;
  });
}

