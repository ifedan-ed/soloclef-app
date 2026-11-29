// The change stream's life on the phone (docs/live.md; the wire contract is
// the server's GET /api/v1/events): one connection while someone is signed in
// AND the app is in front. Everything it touches is handed in (StreamDeps),
// so tests/live-stream.test.ts drives it with fakes and fake timers.
//
// - Open: GET /api/v1/events with the session's bearer token, Last-Event-ID
//   when a change was seen before. A 401 is refreshed and sent once more by
//   the API client (fetchAuthed); a second 401 ends the session there, which
//   signs out and stops this stream. A 403 (not a session) stops it for good:
//   asking again would be refused again.
// - Frames: `ready` first (connected; `resumed: false` means changes may have
//   been missed, so every live read is made stale), then change notices,
//   collected for STREAM_COALESCE_MS and handed over once (indexing a folder
//   sends dozens).
// - Life: any byte (the server's `: keepalive` every 25 s included) proves
//   the connection; none for STREAM_SILENCE_MS and it is dropped. A drop is
//   retried after 1 s, 2 s, 4 s … at most 30 s, each ±20 % so phones that
//   lost the same server don't all come back in the same second; the count
//   starts again after a connection that lived STREAM_STABLE_MS.
// - The app leaving the front closes it (iOS would cut it off anyway, and a
//   phone in a pocket should hold no socket); back in front it reopens at
//   once with Last-Event-ID, and every live read is made stale, so a notice
//   lost in between never leaves a screen behind for long.
import { ServerChangedError, SessionExpiredError } from "../api/errors";
import type { SseHandlers } from "../chat/sse";
import { dedupe, parseFrame } from "./frames";
import type { Change, LiveConnection } from "./types";

/** No byte for this long (two keepalives missed, and some): the connection is dropped and made again. docs/limits.md, "Live data". */
export const STREAM_SILENCE_MS = 60_000;
/** The first retry after a drop. docs/limits.md, "Live data". */
export const STREAM_RETRY_FIRST_MS = 1000;
/** Retries double up to this. docs/limits.md, "Live data". */
export const STREAM_RETRY_MAX_MS = 30_000;
/** Each retry's wait is moved by up to this share either way. docs/limits.md, "Live data". */
export const STREAM_RETRY_JITTER = 0.2;
/** A connection that lived this long starts the retry count again. docs/limits.md, "Live data". */
export const STREAM_STABLE_MS = 30_000;
/** Change notices are collected this long, then read again in one go. docs/limits.md, "Live data". */
export const STREAM_COALESCE_MS = 250;

/** The stream's route, on the same base URL as every other /api/v1 call. */
export const EVENTS_PATH = "/api/v1/events";

/** The stream's request: it asks for an event stream, and names the last change seen so the server can replay what came after it. */
export function eventsRequest(lastEventId: string | null, signal: AbortSignal): RequestInit {
  return { headers: { Accept: "text/event-stream", ...(lastEventId ? { "Last-Event-ID": lastEventId } : {}) }, signal };
}

/** The wait before retry number `attempt` (0 first). Pure. */
export function retryDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(STREAM_RETRY_MAX_MS, STREAM_RETRY_FIRST_MS * 2 ** Math.min(attempt, 30));
  const jittered = base * (1 - STREAM_RETRY_JITTER + 2 * STREAM_RETRY_JITTER * random());
  return Math.round(Math.min(STREAM_RETRY_MAX_MS, jittered));
}

// The reasons a report may carry (features/help/report.ts lists them): the app's own words, never a server's text.
export const REASON_BACKGROUND = "the app is in the background";
export const REASON_REFUSED = "the server refused it (403)";
export const REASON_SIGNED_OUT = "the session ended";
export const REASON_NO_CONNECTION = "no connection";
export const REASON_SILENT = "nothing heard for 60 s";
export const REASON_ENDED = "the server closed it";
export const REASON_NOT_STREAM = "the answer was not a stream";
/** "the server answered 502": a status number, never a body. */
export const reasonStatus = (status: number) => `the server answered ${status}`;

type Timer = unknown;

export type StreamDeps = {
  /** GET /api/v1/events for the signed-in session, with Last-Event-ID when there is one. */
  open(lastEventId: string | null, signal: AbortSignal): Promise<Response>;
  /** Reads the body's frames (lib/chat/sse.ts's readSseStream). */
  read(body: ReadableStream<Uint8Array>, handlers: SseHandlers): Promise<void>;
  /** Whether the app is in front now (AppState "active"). */
  isActive(): boolean;
  /** Told each time the app comes to the front (true) or leaves it (false). */
  onActive(listener: (active: boolean) => void): () => void;
  /** Told when the phone's connection comes back: a retry waiting out its backoff goes at once. */
  onOnline(listener: () => void): () => void;
  /** A coalesced batch of change notices. */
  onChanges(changes: Change[]): void;
  /** Changes may have been missed: every live read is made stale. */
  onResync(): void;
  onStatus(connection: LiveConnection): void;
  setTimer?: (run: () => void, ms: number) => Timer;
  clearTimer?: (timer: Timer) => void;
  now?: () => number;
  random?: () => number;
};

export class EventStream {
  private readonly setTimer: (run: () => void, ms: number) => Timer;
  private readonly clearTimer: (timer: Timer) => void;
  private readonly now: () => number;
  private readonly random: () => number;
  private running = false;
  /** Refused with 403: not asked again until the next start (the next sign-in). */
  private refused = false;
  /** Bumped by every close: an older connection's late callbacks see it and do nothing. */
  private generation = 0;
  private controller: AbortController | null = null;
  private lastEventId: string | null = null;
  private attempt = 0;
  private connectedAt: number | null = null;
  private retryTimer: Timer | null = null;
  private silenceTimer: Timer | null = null;
  private flushTimer: Timer | null = null;
  private pending: Change[] = [];
  private status: LiveConnection = { status: "stopped" };
  private offActive: (() => void) | null = null;
  private offOnline: (() => void) | null = null;

  constructor(private readonly deps: StreamDeps) {
    this.setTimer = deps.setTimer ?? ((run, ms) => setTimeout(run, ms));
    this.clearTimer = deps.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
    this.now = deps.now ?? Date.now;
    this.random = deps.random ?? Math.random;
  }

  /** Signed in: connect now if the app is in front, else when it comes there. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.offActive = this.deps.onActive((active) => this.onActive(active));
    this.offOnline = this.deps.onOnline(() => this.onOnline());
    if (this.deps.isActive()) this.connect();
    else this.setStatus({ status: "stopped", reason: REASON_BACKGROUND });
  }

  /** Signed out (or the signed-in part of the app left): closed, and the last id forgotten with the account. */
  stop(): void {
    this.running = false;
    this.offActive?.();
    this.offOnline?.();
    this.offActive = this.offOnline = null;
    this.close();
    this.cancelRetry();
    this.lastEventId = null;
    this.attempt = 0;
    this.refused = false;
    this.setStatus({ status: "stopped" });
  }

  /** For tests and diagnostics. */
  get lastId(): string | null {
    return this.lastEventId;
  }

  private onActive(active: boolean): void {
    if (!this.running) return;
    if (!active) {
      this.close();
      this.cancelRetry();
      this.setStatus({ status: "stopped", reason: REASON_BACKGROUND });
      return;
    }
    if (this.refused) return;
    // Back in front: what changed meanwhile may not all be replayed (another replica, an id too old), and
    // screens kept their reads from before, so they are made stale now, and the stream opens at once.
    this.deps.onResync();
    this.attempt = 0;
    this.connect();
  }

  private onOnline(): void {
    if (this.running && !this.refused && this.retryTimer !== null && this.deps.isActive()) {
      this.cancelRetry();
      this.connect();
    }
  }

  private connect(): void {
    this.close();
    this.cancelRetry();
    const generation = this.generation;
    const controller = new AbortController();
    this.controller = controller;
    this.setStatus({ status: "connecting" });
    this.armSilence(generation);
    void this.run(generation, controller.signal);
  }

  private async run(generation: number, signal: AbortSignal): Promise<void> {
    const mine = () => generation === this.generation && this.running;
    let response: Response;
    try {
      response = await this.deps.open(this.lastEventId, signal);
    } catch (error) {
      if (!mine()) return;
      // The session ended (a second 401) or the server changed: the sign-out under way stops this stream; until then, nothing to retry.
      if (error instanceof SessionExpiredError || error instanceof ServerChangedError) return this.halt(REASON_SIGNED_OUT);
      return this.dropped(REASON_NO_CONNECTION);
    }
    if (!mine()) return void response.body?.cancel().catch(() => {});
    if (response.status === 403) {
      this.refused = true;
      return this.halt(REASON_REFUSED);
    }
    if (!response.ok || !response.body) return this.dropped(reasonStatus(response.status));
    // A proxy's page in place of the stream (a captive portal, a misrouted path) would read as silence for 60 s.
    if (!(response.headers.get("content-type") ?? "").includes("text/event-stream")) {
      void response.body.cancel().catch(() => {});
      return this.dropped(REASON_NOT_STREAM);
    }
    try {
      await this.deps.read(response.body, {
        onBytes: () => mine() && this.armSilence(generation),
        onEvent: (payload) => mine() && this.onFrame(payload),
        onId: (id) => {
          if (mine()) this.lastEventId = id;
        },
      });
    } catch {
      // A broken connection reads as an error here; the same as the server closing it, below.
    }
    if (mine()) this.dropped(REASON_ENDED);
  }

  private onFrame(payload: unknown): void {
    const frame = parseFrame(payload);
    if (!frame) return;
    if (frame.kind === "ready") {
      this.connectedAt = this.now();
      this.setStatus({ status: "connected" });
      if (!frame.resumed) this.deps.onResync();
      return;
    }
    this.pending.push(frame.change);
    if (this.flushTimer === null) this.flushTimer = this.setTimer(() => this.flush(), STREAM_COALESCE_MS);
  }

  private flush(): void {
    if (this.flushTimer !== null) this.clearTimer(this.flushTimer);
    this.flushTimer = null;
    if (!this.pending.length) return;
    const batch = dedupe(this.pending);
    this.pending = [];
    this.deps.onChanges(batch);
  }

  private armSilence(generation: number): void {
    if (this.silenceTimer !== null) this.clearTimer(this.silenceTimer);
    this.silenceTimer = this.setTimer(() => {
      this.silenceTimer = null;
      if (generation === this.generation && this.running) this.dropped(REASON_SILENT);
    }, STREAM_SILENCE_MS);
  }

  /** The connection went: closed, and tried again after the backoff. */
  private dropped(reason: string): void {
    if (this.connectedAt !== null && this.now() - this.connectedAt >= STREAM_STABLE_MS) this.attempt = 0;
    this.close();
    this.setStatus({ status: "offline", reason });
    const wait = retryDelay(this.attempt, this.random);
    this.attempt += 1;
    this.retryTimer = this.setTimer(() => {
      this.retryTimer = null;
      if (this.running && !this.refused && this.deps.isActive()) this.connect();
    }, wait);
  }

  /** Stopped for a reason a retry can't change. */
  private halt(reason: string): void {
    this.close();
    this.setStatus({ status: "stopped", reason });
  }

  /** Lets go of the connection (if any); notices already collected are handed over, not lost. */
  private close(): void {
    this.generation += 1;
    this.controller?.abort();
    this.controller = null;
    this.connectedAt = null;
    if (this.silenceTimer !== null) this.clearTimer(this.silenceTimer);
    this.silenceTimer = null;
    this.flush();
  }

  private cancelRetry(): void {
    if (this.retryTimer !== null) this.clearTimer(this.retryTimer);
    this.retryTimer = null;
  }

  private setStatus(next: LiveConnection): void {
    if (next.status === this.status.status && next.reason === this.status.reason) return;
    this.status = next;
    this.deps.onStatus(next);
  }
}
