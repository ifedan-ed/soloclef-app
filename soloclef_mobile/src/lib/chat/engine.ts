// The chat engine of one thread (plan §3.4): asks a question, reads its
// answer as it streams, stops it, rejoins it, and shows a turn that runs
// without this phone. Screens read its state through useSyncExternalStore
// (lib/chat/chatStore.ts) and never talk to the server themselves.
//
// States of the thread's turn:
//
//   idle ──send──▶ sending ──200──▶ streaming ──finish──▶ settled
//                    │                 │  │
//                    │ refused         │  └─Stop──▶ cancelling ──idle──▶ settled
//                    ▼                 ▼
//                  failed           detached ──turn-status idle──▶ settled
//
// - detached: a turn runs on the server and this phone does not read its
//   stream: the stream went silent for STREAM_SILENCE_MS (three missed
//   keepalives), closed without `finish`, broke (Wi-Fi to mobile data), the
//   iPhone app went to the background, the server answered 409 THREAD_BUSY,
//   or the turn was started on the website or another phone. The saved steps
//   and partial text show (lib/chat/progress.ts) with Stop, and the saved
//   answer is loaded when turn-status says idle (turnWatcher.ts).
// - A paid turn is never sent again by the engine (transport.ts has the only
//   exceptions, refusals before anything ran). A question whose POST broke
//   before an answer came is looked for in the saved chat; if the server
//   never got it, the text goes back to the box with "Not sent", and only a
//   tap sends it again.
// - Stop: POST cancel-active-turn once, a disabled "Stopping…" until the
//   thread is idle; pressing again sends nothing.
//
// Timers and limits: docs/limits.md, "Chat".
import type { ApiClient, FetchLike } from "../api/client";
import { checkAnswer } from "../api/answers";
import { AbortedError, ApiError, errorMessage, NetworkError } from "../api/errors";
import { route } from "../api/typed";
import { pollingProgress, type LiveProgress } from "./progress";
import type { MentionInfo } from "./mentions";
import { deviceTimeZone, newChatBody, regenerateBody, resumeBody, type Mention, type ResumeDecision, type TurnOptions } from "./request";
import { readSseStream } from "./sse";
import { pairBundleToolCallIds, TurnBuilder, type PendingInterrupt, type TurnMeta } from "./turnBuilder";
import { answerText, elapsedMs, stepsOf, type ChatMessage, type ContentPart, type SavedMessage } from "./parts";
import { threadMessages } from "./savedThread";
import { openTurn, TurnRefused } from "./transport";
import { parseServerTurnStatus, ServerTurnWatcher, type ServerTurnStatus } from "./turnWatcher";

/** No byte for this long (three missed 15 s keepalives) and the phone lets go of the stream and rejoins: 45 s. docs/limits.md. */
export const STREAM_SILENCE_MS = 45000;

/** The answer is redrawn at most this often while it streams: 120 ms. docs/limits.md. */
export const REDRAW_MS = 120;

export type Phase = "idle" | "sending" | "streaming" | "cancelling" | "settled" | "failed" | "detached";

export type NoticeKind = "busy" | "awaiting-approval" | "error" | "not-sent" | "truncated";

export type Notice = { kind: NoticeKind; text: string; code?: string };

export type ChatState = {
  threadId: number;
  phase: Phase;
  /** The saved chat has been read at least once. */
  loaded: boolean;
  messages: ChatMessage[];
  /** What turn-status last said, while this phone is not streaming the turn. */
  server: ServerTurnStatus;
  /** Stop was pressed (here or elsewhere) and the turn has not ended: "Stopping…". */
  stopping: boolean;
  /** When the running turn started, epoch ms (the working strip's clock). */
  startedAt: number | null;
  notice: Notice | null;
  /** Approvals the turn is waiting on. */
  pending: PendingInterrupt[];
  /** A question that was not sent, handed back to the box. */
  draft: string | null;
  followUps: string[];
};

/** A turn is running on this thread (here or elsewhere): Stop shows, Send and Regenerate don't. */
export function isRunning(s: Pick<ChatState, "phase" | "server">): boolean {
  return s.phase === "sending" || s.phase === "streaming" || s.phase === "cancelling" || (s.phase === "detached" && s.server !== "idle");
}

/** Whether the box may send now (online is the caller's to add). */
export function canSend(s: ChatState): boolean {
  return s.loaded && !isRunning(s) && s.pending.length === 0 && s.phase !== "detached";
}


type Reason = "stop" | "silence" | "background" | "dispose" | "superseded";

export type EngineDeps = {
  api: ApiClient;
  /** The fetch whose body streams (lib/chat/streamFetch.ts on a phone). */
  fetchStream: FetchLike;
  now?: () => number;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  sleep?: (ms: number) => Promise<void>;
  /** Where a running turn's saved progress comes from; by default, polling GET /threads/{id}. */
  progress?: LiveProgress;
  /** Puts another source in front of the polling one (lib/chat/liveProgress.ts: a read per change notice while the change stream is connected); `fetchRows` is one read of the saved rows. */
  wrapProgress?: (polling: LiveProgress, fetchRows: (threadId: number) => Promise<SavedMessage[]>) => LiveProgress;
  /** The app is in the background: no polling, a check on return. */
  isHidden?: () => boolean;
  /** The chat named itself (data-thread-title-update). */
  onTitle?: (title: string) => void;
  /** Each paid request (new_chat, regenerate, resume), for the tests' count. */
  onPaidRequest?: (path: string) => void;
};

type Live = {
  controller: AbortController;
  reason: Reason | null;
  builder: TurnBuilder;
  /** The placeholder answer's id while it streams. */
  assistantId: string;
  userId?: string;
  /** The question, to look for in the saved chat if the POST broke. */
  query?: string;
  /** What went with the question, shown on its bubble while the server's copy is on its way. */
  images?: readonly { media_type: string; data: string }[];
  mentions?: readonly Mention[];
  savedCountBefore: number;
  accepted: boolean;
  /** Regenerate and Edit: the saved chat from this index is replaced once the server accepts. */
  replaceFrom?: number;
};

let localIds = 0;
const localId = (kind: string) => `local-${kind}-${++localIds}`;

export class ChatEngine {
  private state: ChatState;
  private readonly listeners = new Set<() => void>();
  private readonly watcher: ServerTurnWatcher;
  private readonly now: () => number;
  private readonly setTimer: (run: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly progress: LiveProgress;
  private live: Live | null = null;
  private saved: ChatMessage[] = [];
  private silenceTimer: unknown = null;
  private redrawTimer: unknown = null;
  private stopProgress: (() => void) | null = null;
  private stopRequested = false;
  private stopWanted = false;
  private stoppedAt: number | null = null;
  /** The question whose POST broke before an answer: checked against the saved chat once the turn is over. */
  private unsure: { query: string; savedCountBefore: number } | null = null;
  private disposed = false;

  constructor(
    readonly threadId: number,
    private readonly deps: EngineDeps,
  ) {
    this.now = deps.now ?? Date.now;
    this.setTimer = deps.setTimer ?? ((run, ms) => setTimeout(run, ms));
    this.clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    const polling = pollingProgress({ fetchRows: (id) => this.fetchRows(id), setTimer: this.setTimer, clearTimer: this.clearTimer });
    this.progress = deps.progress ?? (deps.wrapProgress ? deps.wrapProgress(polling, (id) => this.fetchRows(id)) : polling);
    this.state = { threadId, phase: "idle", loaded: false, messages: [], server: "idle", stopping: false, startedAt: null, notice: null, pending: [], draft: null, followUps: [] };
    this.watcher = new ServerTurnWatcher(threadId, {
      fetchStatus: (id) => this.fetchStatus(id),
      onStatus: (status) => this.onServerStatus(status),
      onFinished: () => void this.onServerFinished(),
      // "Stopping…" from the press until the thread is idle (a Stop answered while the turn still saves stays "Stopping…").
      onStopRequested: (requested) => this.set({ stopping: requested || this.state.server === "cancelling" || (this.stopRequested && this.state.server !== "idle") }),
      isHidden: deps.isHidden,
      setTimer: this.setTimer,
      clearTimer: this.clearTimer,
    });
  }

  // ------------------------------------------------------------ the store
  getState = (): ChatState => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  private set(patch: Partial<ChatState>): void {
    if (this.disposed) return;
    const next = { ...this.state, ...patch };
    const changed = (Object.keys(patch) as (keyof ChatState)[]).some((k) => next[k] !== this.state[k]);
    if (!changed) return;
    this.state = next;
    this.listeners.forEach((fn) => fn());
  }

  // ------------------------------------------------------------ server reads
  private async fetchStatus(threadId: number): Promise<ServerTurnStatus> {
    const body = checkAnswer("GET /api/v1/threads/{thread_id}/turn-status", await this.deps.api.request(route("/api/v1/threads/{thread_id}/turn-status", { thread_id: threadId })));
    const status = parseServerTurnStatus(body);
    if (!status) throw new ApiError("turn-status: unexpected reply", 500);
    return status;
  }

  private async fetchRows(threadId: number): Promise<SavedMessage[]> {
    // Checked against openapi.json (lib/api/answers.ts): a thread without its messages is an error the chat
    // says, never an empty chat drawn as if it had none.
    const body = checkAnswer<{ messages: SavedMessage[] }>("GET /api/v1/threads/{thread_id}", await this.deps.api.request(route("/api/v1/threads/{thread_id}", { thread_id: threadId })));
    return body.messages;
  }

  /** Read the saved chat (and the approvals it waits on) and show it. */
  async reload(): Promise<void> {
    const saved = threadMessages(await this.fetchRows(this.threadId));
    // Approvals are asked for only when the last answer is paused on one (its steps say so).
    const pending = pausedOnApproval(saved) ? await this.fetchPending(saved).catch(() => this.state.pending) : [];
    this.saved = markPending(saved, pending);
    this.set({ loaded: true, messages: this.compose(), pending });
  }

  private async fetchPending(saved: readonly ChatMessage[]): Promise<PendingInterrupt[]> {
    const body = checkAnswer<{ assistant_message_id?: number | null; pending_interrupts?: Record<string, unknown>[] }>(
      "GET /api/v1/threads/{thread_id}/pending-interrupts",
      await this.deps.api.request(route("/api/v1/threads/{thread_id}/pending-interrupts", { thread_id: this.threadId })),
    );
    return pendingFromSaved(body?.pending_interrupts ?? [], saved, body?.assistant_message_id ?? null);
  }

  /** What the chat shows: the saved chat, with this phone's turn on top while it runs. */
  private compose(): ChatMessage[] {
    const live = this.live;
    if (!live) return this.saved;
    const content = live.builder.content();
    const base = live.replaceFrom !== undefined && live.accepted ? this.saved.slice(0, live.replaceFrom) : this.saved;
    const out = base.filter((m) => m.id !== live.assistantId);
    const stamp = new Date(this.now()).toISOString();
    if (live.userId && (live.replaceFrom === undefined || live.accepted)) {
      const id = live.builder.meta.userMessageId;
      const parts: ContentPart[] = [{ type: "text", text: live.query ?? "" }, ...(live.images ?? []).map((img): ContentPart => ({ type: "image", image: `data:${img.media_type};base64,${img.data}` }))];
      const mentionInfos = (live.mentions ?? []) as MentionInfo[];
      out.push({ id: id !== undefined ? `msg-${id}` : live.userId, ...(id !== undefined ? { dbId: id } : {}), role: "user", parts, createdAt: stamp, ...(mentionInfos.length ? { mentions: mentionInfos.map((m) => m.title), mentionInfos } : {}) });
    }
    if (live.accepted || content.length) {
      const id = live.builder.meta.assistantMessageId;
      out.push({ id: live.assistantId, ...(id !== undefined ? { dbId: id } : {}), role: "assistant", parts: content, createdAt: stamp, ...(live.builder.meta.turnId ? { turnId: live.builder.meta.turnId } : {}) });
    }
    return out;
  }

  /** The stream is over (or let go): what it showed stays as the saved chat until the server's copy replaces it. */
  private freeze(live: Live): void {
    const shown = this.compose();
    this.live = null;
    if (!live.accepted) return;
    this.saved = shown;
    // The question and the answer as this phone showed them, kept over the saved progress until the server's copy has caught up.
    const userId = live.builder.meta.userMessageId;
    const ids = new Set([live.assistantId, userId !== undefined ? `msg-${userId}` : live.userId]);
    this.frozen = shown.filter((m) => ids.has(m.id));
  }

  // ------------------------------------------------------------ opening
  /**
   * The chat as this phone last kept it (features/chat/keptChat.ts), shown
   * until the server's copy comes, and still shown if it can't (offline). It
   * never replaces a chat already read.
   */
  prime(messages: readonly ChatMessage[]): void {
    if (this.state.loaded || this.state.phase !== "idle" || this.saved.length || !messages.length) return;
    this.saved = [...messages];
    this.set({ messages: this.compose() });
  }

  /** The chat is shown: read it, and look whether a turn runs on it (here or anywhere). */
  async open(): Promise<void> {
    await this.reload().catch(() => this.set({ loaded: true }));
    if (!this.live) await this.watcher.refresh();
  }

  /** The app came back to the front, the connection came back, or the change stream said the thread changed: look again soon. */
  hint(): void {
    if (this.live) return;
    void this.watcher.check({ soon: true });
  }

  /** The app went to the background. On an iPhone the stream would be cut off: let go of it now and rejoin on return. */
  background(platform: string): void {
    if (platform === "ios" && this.live && this.state.phase === "streaming") this.detachStream("background");
  }

  // ------------------------------------------------------------ asking
  send(query: string, options: TurnOptions = {}): Promise<void> {
    const text = query.trim();
    if ((!text && !options.images?.length) || !canSend(this.state)) return Promise.resolve();
    const body = newChatBody({ threadId: this.threadId, query: text, history: this.saved, timeZone: deviceTimeZone(), ...options });
    return this.run("/api/v1/new_chat", body, { query: text, user: true, images: options.images, mentions: options.mentions });
  }

  /**
   * Regenerate the answer to `questionId` (the latest question when left
   * out), or Edit it with `editedQuery` (and new pictures and mentions).
   * `revertActions`: undo what the turns after it did first (the web's
   * "Revert all & resubmit"), with the tools switched on now. The mentions
   * of the question asked again go with it, as the web sends them.
   */
  regenerate({ questionId, editedQuery = null, revertActions, images, mentions, disabledTools }: { questionId?: number; editedQuery?: string | null; revertActions?: boolean; images?: TurnOptions["images"]; mentions?: readonly Mention[]; disabledTools?: readonly string[] } = {}): Promise<void> {
    if (!canSend(this.state)) return Promise.resolve();
    const question = questionId != null ? this.saved.find((m) => m.dbId === questionId) : [...this.saved].reverse().find((m) => m.role === "user");
    if (!question?.dbId) return Promise.resolve();
    const at = this.saved.indexOf(question);
    const kept = (question.mentionInfos ?? []).filter((m): m is Mention => m.kind === "doc" || m.kind === "folder");
    const sent = editedQuery !== null ? (mentions ?? []) : kept;
    const body = regenerateBody({ fromMessageId: question.dbId, editedQuery, revertActions, mentions: sent, images, disabledTools });
    const shownQuery = editedQuery ?? answerText(question.parts);
    const shownImages = editedQuery !== null ? images : question.parts.flatMap((p) => (p.type === "image" ? [imageOf(p.image)] : [])).filter((i): i is { media_type: string; data: string } => i !== null);
    return this.run(route("/api/v1/threads/{thread_id}/regenerate", { thread_id: this.threadId }), body, { query: shownQuery, user: true, replaceFrom: at, images: shownImages, mentions: sent });
  }

  /**
   * Answer the approvals the turn waits on: one decision per card, in
   * order (lib/chat/hitl.ts decisionsFor builds the list, each with its
   * approval's id). A structured question's answer is one decision of its own.
   */
  answer(decisions: readonly ResumeDecision[], { disabledTools }: { disabledTools?: readonly string[] } = {}): Promise<void> {
    const pending = this.state.pending;
    if (!pending.length || isRunning(this.state)) return Promise.resolve();
    const toolCallIds = pending.flatMap((p) => p.toolCallIds);
    const paused = [...this.saved].reverse().find((m) => m.role === "assistant");
    const builder = TurnBuilder.continuing(paused?.parts ?? [], this.now);
    builder.decide(toolCallIds, decisions as readonly { type: string; edited_action?: { args?: Record<string, unknown> } | null }[]);
    const body = resumeBody({ decisions, disabledTools });
    this.set({ pending: [] });
    return this.run(route("/api/v1/threads/{thread_id}/resume", { thread_id: this.threadId }), body, { user: false, builder, assistantId: paused?.id, restorePending: pending });
  }

  private async run(path: string, body: unknown, how: { query?: string; user: boolean; replaceFrom?: number; builder?: TurnBuilder; assistantId?: string; restorePending?: PendingInterrupt[]; images?: readonly { media_type: string; data: string }[]; mentions?: readonly Mention[] }): Promise<void> {
    const controller = new AbortController();
    const live: Live = {
      controller,
      reason: null,
      builder: how.builder ?? new TurnBuilder(this.now),
      assistantId: how.assistantId ?? localId("assistant"),
      userId: how.user ? localId("user") : undefined,
      query: how.query,
      images: how.images,
      mentions: how.mentions,
      savedCountBefore: this.saved.length,
      accepted: false,
      replaceFrom: how.replaceFrom,
    };
    this.live = live;
    this.stopRequested = false;
    this.stopWanted = false;
    this.unsure = null;
    this.watcher.pause();
    this.set({ phase: "sending", notice: null, draft: null, followUps: [], startedAt: this.now(), stopping: false, server: "idle", messages: this.compose() });

    let response: Response;
    try {
      response = await openTurn({ api: this.deps.api, path, body, fetchImpl: this.deps.fetchStream, signal: controller.signal, stoppedAt: this.stoppedAt, now: this.now, sleep: this.deps.sleep, onPost: () => this.deps.onPaidRequest?.(path) });
    } catch (error) {
      if (this.live === live) this.live = null;
      if (how.restorePending && !(error instanceof TurnRefused && error.code === "THREAD_BUSY")) this.set({ pending: how.restorePending });
      this.notStarted(error, how.user ? (how.query ?? null) : null, live);
      return;
    }
    if (this.live !== live) {
      // Let go while the POST was out (sign-out): the turn runs on the server; nothing reads it here.
      live.controller.abort();
      return;
    }
    live.accepted = true;
    if (this.stopWanted) {
      this.set({ messages: this.compose() });
      await this.cancelNow();
      return;
    }
    this.set({ phase: "streaming", messages: this.compose() });
    await this.readStream(response, live);
  }

  /** The POST failed before any answer: refused, or broken on the way. */
  private notStarted(error: unknown, query: string | null, live: Live): void {
    if (error instanceof TurnRefused) {
      const back = query;
      if (error.code === "THREAD_BUSY" || error.code === "TURN_CANCELLING") {
        // A turn runs here from somewhere else: say so, then show it running with Stop.
        this.set({ phase: "detached", notice: { kind: "busy", text: error.message, code: error.code }, draft: back, messages: this.compose(), startedAt: null });
        this.rejoin();
        return;
      }
      if (error.code === "THREAD_AWAITING_APPROVAL") {
        this.set({ phase: "failed", notice: { kind: "awaiting-approval", text: error.message, code: error.code }, draft: back, messages: this.compose(), startedAt: null });
        void this.reload().catch(() => {});
        this.watcher.resume();
        return;
      }
      const kind: NoticeKind = "error";
      this.set({ phase: "failed", notice: { kind, text: error.message, code: error.code }, draft: back, messages: this.compose(), startedAt: null });
      this.watcher.resume();
      return;
    }
    if (error instanceof AbortedError || live.reason) {
      // Let go on purpose (sign-out, a newer turn): nothing to say.
      this.set({ phase: "idle", messages: this.compose(), startedAt: null });
      this.watcher.resume();
      return;
    }
    // Broken on the way: the server may have started the turn. Never sent
    // again by itself: watch the thread, then look for the question in the
    // saved chat (onServerFinished).
    if (query) this.unsure = { query, savedCountBefore: live.savedCountBefore };
    this.set({ phase: "detached", messages: this.compose(), stopping: false });
    this.rejoin();
  }

  /** Watch the thread's turn from the server's side: turn-status now and on, the saved progress while it runs. */
  private rejoin(): void {
    this.watcher.resume();
    void this.watcher.refresh().then(() => this.afterWatch());
  }

  /** After a check: if the thread is idle and nothing ran, settle now. */
  private afterWatch(): void {
    if (this.live || (this.state.phase !== "detached" && this.state.phase !== "cancelling")) return;
    if (this.watcher.current === "idle") void this.onServerFinished();
  }

  // ------------------------------------------------------------ the stream
  private async readStream(response: Response, live: Live): Promise<void> {
    const builder = live.builder;
    const arm = () => {
      if (this.silenceTimer !== null) this.clearTimer(this.silenceTimer);
      this.silenceTimer = this.setTimer(() => {
        this.silenceTimer = null;
        if (this.live === live) this.detachStream("silence");
      }, STREAM_SILENCE_MS);
    };
    arm();
    let broke = false;
    try {
      if (!response.body) throw new NetworkError("The server did not stream an answer.");
      await readSseStream(response.body as ReadableStream<Uint8Array>, {
        onBytes: arm,
        onEvent: (event) => {
          if (this.live !== live) return;
          if (builder.apply(event)) this.scheduleRedraw();
          this.sideEffects(builder.meta);
        },
      });
    } catch {
      broke = true;
    } finally {
      if (this.silenceTimer !== null) this.clearTimer(this.silenceTimer);
      this.silenceTimer = null;
      this.flushRedraw();
    }
    if (this.live !== live) return; // let go already (Stop, silence, background, sign-out)
    this.freeze(live);
    const meta = builder.meta;
    if (meta.error && (meta.error.code === "THREAD_BUSY" || meta.error.code === "TURN_CANCELLING")) {
      this.set({ phase: "detached", notice: { kind: "busy", text: meta.error.message, code: meta.error.code }, messages: this.saved });
      this.rejoin();
      return;
    }
    if (meta.finished || meta.error) {
      await this.settle(meta);
      return;
    }
    // Closed or broke without `finish` (a dropped connection, a switch from
    // Wi-Fi to mobile data, a proxy): the turn may still run on the server.
    // Rejoin it; never send it again.
    this.set({ phase: "detached", messages: this.saved, notice: broke ? null : this.state.notice });
    this.rejoin();
  }

  /** What this phone's stream last showed (its question and answer), kept while the saved progress is behind it. */
  private frozen: ChatMessage[] = [];

  private sideEffects(meta: TurnMeta): void {
    if (meta.title) {
      this.deps.onTitle?.(meta.title.title);
      meta.title = undefined;
    }
    if (meta.status === "cancelling" && !this.state.stopping) this.set({ stopping: true });
  }

  private scheduleRedraw(): void {
    if (this.redrawTimer !== null) return;
    this.redrawTimer = this.setTimer(() => {
      this.redrawTimer = null;
      this.set({ messages: this.compose() });
    }, REDRAW_MS);
  }

  private flushRedraw(): void {
    if (this.redrawTimer !== null) {
      this.clearTimer(this.redrawTimer);
      this.redrawTimer = null;
    }
    this.set({ messages: this.compose() });
  }

  /** The turn ended on this stream: show the saved answer. */
  private async settle(meta: TurnMeta): Promise<void> {
    const notice: Notice | null = meta.error ? { kind: "error", text: meta.error.message, code: meta.error.code } : meta.truncated ? { kind: "truncated", text: "The answer was cut off: the model hit its output limit." } : null;
    this.frozen = [];
    this.set({ phase: meta.error ? "failed" : "settled", notice, pending: meta.interrupts, followUps: meta.followUps, startedAt: null, stopping: false, messages: this.saved });
    this.watcher.resume();
    await this.reload().catch(() => {});
  }

  /** Let go of this phone's stream; the turn goes on on the server, and the phone rejoins it. */
  private detachStream(reason: Reason): void {
    const live = this.live;
    if (!live) return;
    live.reason = reason;
    this.freeze(live);
    live.controller.abort();
    if (this.silenceTimer !== null) this.clearTimer(this.silenceTimer);
    this.silenceTimer = null;
    if (reason === "dispose") return;
    this.set({ phase: reason === "stop" ? "cancelling" : "detached", messages: this.saved });
    if (reason !== "stop") this.rejoin();
    else this.watcher.resume();
  }

  // ------------------------------------------------------------ Stop
  /** Stop the running turn, wherever it was started. A second press sends nothing. */
  async stop(): Promise<void> {
    if (this.stopRequested || !isRunning(this.state)) return;
    this.stopRequested = true;
    this.stoppedAt = this.now();
    this.set({ phase: "cancelling", stopping: true });
    if (this.live && !this.live.accepted) {
      // Not accepted yet: stopped as soon as it is (run()), so no turn is left running unseen.
      this.stopWanted = true;
      return;
    }
    await this.cancelNow();
  }

  /** Let go of the stream, ask the server to stop (once), and wait for the thread to be idle. */
  private async cancelNow(): Promise<void> {
    this.detachStream("stop");
    try {
      await this.watcher.stop(async () => {
        await this.deps.api.request(route("/api/v1/threads/{thread_id}/cancel-active-turn", { thread_id: this.threadId }), { method: "POST" });
      });
    } catch {
      // The request failed (offline): the turn-status checks go on, and Stop shows again while the turn runs.
      this.stopRequested = false;
      this.set({ stopping: this.state.server === "cancelling", phase: this.state.server === "idle" ? this.state.phase : "detached" });
    }
    if (this.state.phase === "cancelling" && this.watcher.current === "idle") await this.onServerFinished();
  }

  // ------------------------------------------------------------ the watcher
  private onServerStatus(status: ServerTurnStatus): void {
    if (this.live) return;
    const running = status !== "idle";
    const patch: Partial<ChatState> = { server: status, stopping: status === "cancelling" || (running && this.stopRequested) };
    if (running && this.state.phase !== "cancelling") patch.phase = "detached";
    if (running && this.state.startedAt === null) patch.startedAt = this.startedFromSaved();
    this.set(patch);
    if (running) this.startProgress();
    else this.stopProgressPoll();
  }

  /** When a turn this phone did not start began: its answer's row is made as it starts; else what its saved clock says. */
  private startedFromSaved(): number {
    const now = this.now();
    const last = [...this.state.messages].reverse().find((m) => m.role === "assistant");
    const made = last ? Date.parse(last.createdAt) : NaN;
    if (Number.isFinite(made) && made <= now && now - made < 24 * 3600_000 && stepsOf(last?.parts ?? [])?.data.timing?.status !== "completed") return made;
    const ms = elapsedMs(stepsOf(last?.parts ?? []), now);
    return now - (ms ?? 0);
  }

  private startProgress(): void {
    if (this.stopProgress || this.deps.isHidden?.()) return;
    this.stopProgress = this.progress.watch(this.threadId, (rows) => {
      if (this.live) return;
      this.saved = withFrozen(threadMessages(rows), this.frozen);
      this.set({ loaded: true, messages: this.saved });
    });
  }

  private stopProgressPoll(): void {
    this.stopProgress?.();
    this.stopProgress = null;
  }

  /** turn-status says idle after a turn ran: load the saved answer. */
  private finishing: Promise<void> | null = null;

  private onServerFinished(): Promise<void> {
    if (this.live) return Promise.resolve();
    if (!this.finishing) this.finishing = this.finishTurn().finally(() => (this.finishing = null));
    return this.finishing;
  }

  private async finishTurn(): Promise<void> {
    this.stopProgressPoll();
    this.frozen = [];
    const unsure = this.unsure;
    this.unsure = null;
    await this.reload().catch(() => {});
    this.stopRequested = false;
    const patch: Partial<ChatState> = { phase: "settled", server: "idle", stopping: false, startedAt: null };
    if (unsure && !this.saved.slice(unsure.savedCountBefore).some((m) => m.role === "user" && answerText(m.parts).trim() === unsure.query)) {
      // The server never got it: back to the box, sent again only by a tap.
      patch.phase = "failed";
      patch.notice = { kind: "not-sent", text: "Not sent: the connection dropped. Your question is back in the box." };
      patch.draft = unsure.query;
    }
    if (this.state.notice?.kind === "busy" && !patch.notice) patch.notice = null;
    this.set(patch);
  }

  // ------------------------------------------------------------ the box
  /** The box took the handed-back question. */
  takeDraft(): string | null {
    const d = this.state.draft;
    if (d !== null) this.set({ draft: null });
    return d;
  }

  dismissNotice(): void {
    this.set({ notice: null });
  }

  /** Sign-out, or the chat is gone: stop reading, stop watching, forget. The turn on the server is not touched. */
  dispose(): void {
    if (this.live) this.detachStream("dispose");
    this.stopProgressPoll();
    if (this.redrawTimer !== null) this.clearTimer(this.redrawTimer);
    this.watcher.dispose();
    this.disposed = true;
    this.listeners.clear();
  }

  /** The working strip's words for this turn, or null when nothing runs. */
  work(): { startedAt: number; stopping: boolean } | null {
    return isRunning(this.state) ? { startedAt: this.state.startedAt ?? this.now(), stopping: this.state.stopping } : null;
  }

  describeError(error: unknown): string {
    return errorMessage(error, "The answer could not be completed.");
  }
}

/**
 * The saved progress, with this phone's own question and answer kept where
 * the saved copy is still behind them (the backend saves progress every 3 s):
 * a message the server has not saved yet stays at the end, and an answer
 * that shows less on the server than it showed here keeps what was shown.
 */
export function withFrozen(saved: ChatMessage[], frozen: readonly ChatMessage[]): ChatMessage[] {
  if (!frozen.length) return saved;
  const out = [...saved];
  for (const f of frozen) {
    const at = f.dbId !== undefined ? out.findIndex((m) => m.dbId === f.dbId) : -1;
    if (at < 0) {
      out.push(f);
      continue;
    }
    if (f.role === "assistant" && shows(out[at].parts) < shows(f.parts)) out[at] = { ...out[at], parts: f.parts };
  }
  return out;
}

/** /pending-interrupts' answer, each approval paired with the paused answer's tool cards (one pairing for all, in order). */
export function pendingFromSaved(list: readonly Record<string, unknown>[], messages: readonly ChatMessage[], assistantMessageId: number | null): PendingInterrupt[] {
  const answer = messages.find((m) => m.dbId === assistantMessageId) ?? [...messages].reverse().find((m) => m.role === "assistant");
  const parts = answer?.parts ?? [];
  const index = new Map<string, number>();
  parts.forEach((p, i) => {
    if (p.type === "tool-call") index.set(p.toolCallId, i);
  });
  const shape = parts.map((p) => (p.type === "tool-call" ? { type: p.type, toolName: p.toolName } : { type: p.type }));
  const requests = list.flatMap((data) => (Array.isArray(data.action_requests) ? (data.action_requests as { name: string }[]) : []));
  const paired = pairBundleToolCallIds(index, shape, requests);
  let k = 0;
  return list.map((data) => {
    const n = Array.isArray(data.action_requests) ? data.action_requests.length : 0;
    const ids = paired.slice(k, k + n).map((id, i) => id ?? String(data.tool_call_id ?? `interrupt-${requests[k + i]?.name}-${i}`));
    k += n;
    const interruptId = String(data.tool_call_id ?? data.interrupt_id ?? "");
    return { interruptId, data, toolCallIds: data.type === "structured_question" && ids.length === 0 ? [interruptId] : ids };
  });
}

/** A saved question's picture (a data: URL) as the payload shape, for showing it again on a Regenerate. */
function imageOf(dataUrl: string): { media_type: string; data: string } | null {
  const m = /^data:(image\/[a-z]+);base64,([\s\S]+)$/i.exec(dataUrl);
  return m ? { media_type: m[1].toLowerCase(), data: m[2] } : null;
}

/** How much a message shows: its text and its cards, for "has the saved copy caught up?". */
function shows(parts: readonly ContentPart[]): number {
  return answerText(parts).length + parts.filter((p) => p.type === "tool-call").length * 1000 + (stepsOf(parts)?.data.activities.length ?? 0) * 1000;
}

/** The last answer stopped to wait for an approval: its steps' clock is paused, or a step awaits approval. */
export function pausedOnApproval(messages: readonly ChatMessage[]): boolean {
  const last = [...messages].reverse().find((m) => m.role === "assistant");
  const steps = stepsOf(last?.parts ?? []);
  return !!steps && (steps.data.timing?.status === "paused" || steps.data.activities.some((a) => a.status === "awaiting_approval"));
}

/** Saved answers waiting on an approval show the card on their tool call (the web's pending-interrupts reattach). */
function markPending(messages: ChatMessage[], pending: readonly PendingInterrupt[]): ChatMessage[] {
  if (!pending.length) return messages;
  const ids = new Map<string, Record<string, unknown>>();
  for (const p of pending) for (const id of p.toolCallIds) ids.set(id, p.data);
  let lastAssistant = -1;
  messages.forEach((m, i) => {
    if (m.role === "assistant") lastAssistant = i;
  });
  return messages.map((m, i) => {
    if (m.role !== "assistant") return m;
    let touched = false;
    const parts = m.parts.map((p) => {
      if (p.type !== "tool-call" || !ids.has(p.toolCallId)) return p;
      touched = true;
      return { ...p, result: { __interrupt__: true, ...ids.get(p.toolCallId) } };
    });
    // An approval with no card of its own (a specialist's) gets one on the paused answer.
    if (i === lastAssistant) {
      for (const p of pending) {
        p.toolCallIds.forEach((id, k) => {
          if (parts.some((q) => q.type === "tool-call" && q.toolCallId === id)) return;
          const req = (Array.isArray(p.data.action_requests) ? p.data.action_requests[k] : undefined) as { name?: string; args?: Record<string, unknown> } | undefined;
          parts.push({ type: "tool-call", toolCallId: id, toolName: req?.name ?? "approval", args: req?.args ?? {}, result: { __interrupt__: true, ...p.data } });
          touched = true;
        });
      }
    }
    return touched ? { ...m, parts } : m;
  });
}
