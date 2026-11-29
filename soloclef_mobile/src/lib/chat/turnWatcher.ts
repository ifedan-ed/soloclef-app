// Whether a turn is running on a thread while this phone is not reading its
// stream: started on the website or another phone, started here before the
// app went to the background, or a stream this phone let go of. Asks
// GET /threads/{id}/turn-status every SERVER_TURN_POLL_MS while the turn
// runs, SERVER_TURN_SETTLE_MS for the first check after a hint (a 409, Stop
// answered, the app back in front), and says when the turn has ended so the
// chat reloads the saved answer.
//
// The web's ServerTurnWatcher (the website's features/chat-thread/
// server-turn/server-turn-watcher.ts), copied; tests/web/turn-watcher.test.ts
// runs the same script on both. Limits: docs/limits.md, "Chat".

export type ServerTurnStatus = "idle" | "busy" | "cancelling";

/** While a turn runs elsewhere, turn-status is asked this often: 4 s (the web's SERVER_TURN_POLL_MS). docs/limits.md. */
export const SERVER_TURN_POLL_MS = 4000;

/** The first check after a hint comes this soon instead: 1 s (the web's SERVER_TURN_SETTLE_MS). docs/limits.md. */
export const SERVER_TURN_SETTLE_MS = 1000;

export function parseServerTurnStatus(value: unknown): ServerTurnStatus | null {
  if (typeof value !== "object" || value === null) return null;
  const status = (value as { status?: unknown }).status;
  return status === "idle" || status === "busy" || status === "cancelling" ? status : null;
}

export interface ServerTurnWatcherDeps {
  fetchStatus: (threadId: number) => Promise<ServerTurnStatus>;
  onStatus: (status: ServerTurnStatus) => void;
  /** A turn this watcher saw running has ended: reload the thread's messages. */
  onFinished: () => void;
  /** Stop was pressed here and its answer is not in yet: show "Stopping…", not Stop. */
  onStopRequested?: (requested: boolean) => void;
  /** The app is in the background: no polling (a check on return instead). */
  isHidden?: () => boolean;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export class ServerTurnWatcher {
  private status: ServerTurnStatus = "idle";
  private inFlight = false;
  private checkAgain = false;
  private settling = false;
  private paused = false;
  private disposed = false;
  private stopRequested = false;
  private timer: unknown = null;
  private waiters: (() => void)[] = [];
  private readonly setTimer: (run: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly isHidden: () => boolean;

  constructor(
    private readonly threadId: number,
    private readonly deps: ServerTurnWatcherDeps,
    private readonly pollMs: number = SERVER_TURN_POLL_MS,
    private readonly settleMs: number = SERVER_TURN_SETTLE_MS,
  ) {
    this.setTimer = deps.setTimer ?? ((run, ms) => setTimeout(run, ms));
    this.clearTimer = deps.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
    this.isHidden = deps.isHidden ?? (() => false);
  }

  get current(): ServerTurnStatus {
    return this.status;
  }

  /** This phone holds the turn's live stream, which shows the turn itself: stop checking until it lets go. */
  pause(): void {
    this.paused = true;
    this.cancelTimer();
    this.releaseWaiters();
    this.setStatus("idle", { finished: false });
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    void this.check();
  }

  /** Ask the backend now; `soon` makes the follow-up check come quickly. */
  async check({ soon = false }: { soon?: boolean } = {}): Promise<void> {
    if (this.disposed || this.paused) {
      this.releaseWaiters();
      return;
    }
    if (soon) this.settling = true;
    if (this.inFlight) {
      this.checkAgain = true;
      return;
    }
    this.cancelTimer();
    this.inFlight = true;
    let next: ServerTurnStatus | null = null;
    try {
      next = await this.deps.fetchStatus(this.threadId);
    } catch {
      next = null; // keep what we knew; try again on the next tick
    } finally {
      this.inFlight = false;
    }
    if (this.disposed || this.paused) {
      this.releaseWaiters();
      return;
    }
    if (next) this.setStatus(next, { finished: true });
    if (this.checkAgain) {
      this.checkAgain = false;
      void this.check();
      return;
    }
    this.releaseWaiters();
    const delay = this.settling ? Math.min(this.settleMs, this.pollMs) : this.pollMs;
    this.settling = false;
    if (this.status !== "idle" && !this.isHidden()) {
      this.timer = this.setTimer(() => {
        this.timer = null;
        void this.check();
      }, delay);
    }
  }

  /** Ask now and resolve once a status fetched after this call is applied. */
  refresh(): Promise<void> {
    if (this.disposed || this.paused) return Promise.resolve();
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      void this.check({ soon: true });
    });
  }

  /** Stop the turn: `send` asks the backend; "Stopping…" from the press until a status after the answer is in. A second press sends nothing. */
  async stop(send: () => Promise<void>): Promise<void> {
    if (this.stopRequested) return;
    this.setStopRequested(true);
    try {
      await send();
    } finally {
      await this.refresh();
      this.setStopRequested(false);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.cancelTimer();
    this.releaseWaiters();
  }

  private setStopRequested(requested: boolean): void {
    this.stopRequested = requested;
    if (!this.disposed) this.deps.onStopRequested?.(requested);
  }

  private releaseWaiters(): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const resolve of waiters) resolve();
  }

  private setStatus(next: ServerTurnStatus, { finished }: { finished: boolean }): void {
    const previous = this.status;
    if (previous === next) return;
    this.status = next;
    this.deps.onStatus(next);
    if (finished && previous !== "idle" && next === "idle") this.deps.onFinished();
  }

  private cancelTimer(): void {
    if (this.timer !== null) {
      this.clearTimer(this.timer);
      this.timer = null;
    }
  }
}
