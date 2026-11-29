// Talks to Soloclef with this phone's session:
//
// - The refresh token is the only thing kept on the phone (SecureStore,
//   lib/storage/secure.ts). The access token lives in memory only, so every
//   cold start spends one refresh. Beside it, apart from the session, each
//   server's known-device token (KnownDeviceStore), which signs nobody in.
// - One shared refresh: refresh tokens are single use (the backend rotates
//   them), so callers that need one while it is in flight wait for it.
// - Refreshed ahead of expiry (REFRESH_AHEAD_SECONDS) and after a 401.
// - Only a 400 or 401 from the refresh ends the session. No connection, a
//   429 or a 5xx never does: the refresh is tried once more after
//   REFRESH_RETRY_MS, then the request fails and the session stays. Not
//   tried again when the phone signed out or the server changed meanwhile.
// - A sign-in or refresh whose answer comes after a sign-out, or after the
//   server changed (Change server), keeps nothing and ends nothing (a refresh
//   refused then was the old session's): one server's session is never kept
//   for another, nor sent to it.
// - A request is sent, and sent again after a 401, only to the server it was
//   made for and with that session's token: a sign-out or a change of server
//   since it started fails it with ServerChangedError, unsent (fetchAuthed;
//   a download's own retry the same, lib/files/fs.ts).
// - A read (GET) waits no longer than READ_ANSWER_MS for its token, and as
//   long again for the answer to begin; the refresh it waits on is never
//   timed or cancelled, and writes are never timed.
// Limits and timers: docs/limits.md, "Sign-in".
import { noteApiError } from "../errors/lastError";
import { CLIENT_HEADER } from "./clientHeader";
import { AbortedError, ApiError, isAbortError, NetworkError, parseErrorBody, ServerChangedError, SessionExpiredError } from "./errors";
import { appSessionSchema, tokenResponseSchema } from "./schemas";

/** What the phone keeps between starts (SecureStore). */
export interface StoredSession {
  refreshToken: string;
  /** Where the server's single sign-on has its own sign-out, when the sign-in said (B1); Android's "Also sign out of …" opens it. */
  endSessionUrl?: string | null;
  /** This sign-in's family on the server (B3): the row that is "This phone" in the signed-in devices list. */
  sessionId?: string | null;
  /**
   * The server this session belongs to (lib/api/server.ts). A session is only
   * ever sent to its own server: one kept for another (a change of server cut
   * short) is forgotten unread. Kept before servers could be chosen, it has
   * none, and belongs to the default server (`legacyServer`).
   */
  server?: string | null;
}

export interface SessionStore {
  load(): Promise<StoredSession | null>;
  save(session: StoredSession): Promise<void>;
  clear(): Promise<void>;
}

/**
 * Where the phone keeps each server's known-device token (soloclef_api
 * internal/knowndevice; lib/storage/knownDevice.ts): apart from the session,
 * because it outlives a sign-out, and keyed by the server, because a token
 * is only ever sent back to the server that signed it.
 */
export interface KnownDeviceStore {
  load(server: string): Promise<string | null>;
  save(server: string, token: string): Promise<void>;
}

/** The subset of fetch the client relies on, so tests can pass a fake. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface RequestOptions {
  method?: Method;
  /** JSON-encoded unless it is FormData or a string. */
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

export interface ApiClientOptions {
  /** The server, or how to read it at each request (the chosen one can change: lib/api/server.ts). */
  baseUrl: string | (() => string);
  /** The server a kept session that names none belongs to (the default one); without it such a session goes to any. */
  legacyServer?: () => string;
  store: SessionStore;
  /** Each server's known-device token, sent with a password sign-in and kept from every sign-in's answer. */
  knownDevices: KnownDeviceStore;
  fetch?: FetchLike;
  /** Called once when the server has ended the session (the refresh was refused with 400 or 401). */
  onSessionEnded?: () => void;
  /** Epoch milliseconds; injectable for tests. */
  now?: () => number;
  /** Waits; injectable for tests. */
  sleep?: (ms: number) => Promise<void>;
  /** Headers added to every request, read at send time (the language: lib/i18n/locale.ts). */
  headers?: () => Record<string, string>;
}

/** Refresh when the access token has less than this left: 5 minutes. docs/limits.md. */
export const REFRESH_AHEAD_SECONDS = 300;

/** A refresh that failed for any reason but 400/401 is tried once more after this: 3 s. docs/limits.md. */
export const REFRESH_RETRY_MS = 3000;

/**
 * A read (GET) is given up as a lost connection ("Unable to connect…") after
 * 30 s of waiting for the access token, and after 30 s more of waiting for
 * the server to begin its answer: the screen's own retry, or Try again, asks
 * afresh. Expo's fetch sets no timeout of its own (`timeoutInterval = 0`), so
 * before this a read whose request, or whose token's refresh, went out on a
 * connection that had died could wait for ever. The owner's quiz stayed on
 * "Loading…" with its file fine and no read of it in the server's logs
 * (2026-10-10); either wait may have been the cause (never reproduced).
 * The refresh itself is never timed, cancelled or sent again (a refresh
 * token is single use): the read stops waiting, the refresh carries on.
 * Only the start of the answer counts: a long download is not cut. Writes
 * are not timed: one the server may still carry out is never given up and
 * sent again. docs/limits.md, "Sign-in".
 */
export const READ_ANSWER_MS = 30_000;


type Access = { token: string; expiresAt: number };

type RefreshOutcome = { kind: "ok" } | { kind: "ended" } | { kind: "failed"; error: Error };

/** The server chosen and the sign-out count at one moment: what a sign-in, a refresh or a request was made for. */
export type ApiMoment = { readonly server: string; readonly generation: number };

/** A request a sign-out or a change of server overtook: not sent (lib/outbox treats it as not sent yet, never as refused). */
const NOT_SENT = "You signed out, or the server changed, before this could be sent.";

export class ApiClient {
  private readonly base: () => string;
  private readonly legacyServer?: () => string;
  private readonly store: SessionStore;
  private readonly knownDevices: KnownDeviceStore;
  private readonly fetchImpl: FetchLike;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly extraHeaders: () => Record<string, string>;
  private onSessionEnded?: () => void;
  private session: StoredSession | null = null;
  private access: Access | null = null;
  private loaded = false;
  private refreshing: Promise<RefreshOutcome> | null = null;
  /** Counts forget(): a refresh begun before one never keeps what it brings back. */
  private forgotten = 0;

  constructor(options: ApiClientOptions) {
    const baseUrl = options.baseUrl;
    this.base = typeof baseUrl === "function" ? () => baseUrl().replace(/\/+$/, "") : () => baseUrl.replace(/\/+$/, "");
    this.legacyServer = options.legacyServer;
    this.store = options.store;
    this.knownDevices = options.knownDevices;
    // Called unbound: a browser's fetch throws "Illegal invocation" with any other `this`.
    const fetchFn = options.fetch ?? ((url: string, init: RequestInit) => fetch(url, init));
    this.fetchImpl = (url, init) => fetchFn(url, init);
    this.now = options.now ?? (() => Date.now());
    this.sleep = options.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
    this.onSessionEnded = options.onSessionEnded;
    this.extraHeaders = options.headers ?? (() => ({}));
  }

  get serverUrl(): string {
    return this.base();
  }

  setSessionEndedHandler(handler: (() => void) | undefined): void {
    this.onSessionEnded = handler;
  }

  url(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    return `${this.base()}${path.startsWith("/") ? "" : "/"}${path}`;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    const kept = await this.store.load();
    if (kept && !this.belongsHere(kept)) {
      // Another server's session (a change of server that was cut short): never sent here, and gone.
      this.session = null;
      this.loaded = true;
      await this.store.clear().catch(() => {});
      return;
    }
    this.session = kept;
    this.loaded = true;
  }

  private belongsHere(session: StoredSession): boolean {
    const owner = session.server ?? this.legacyServer?.() ?? null;
    return owner === null || owner.replace(/\/+$/, "") === this.base();
  }

  async hasSession(): Promise<boolean> {
    await this.ensureLoaded();
    return this.session !== null;
  }

  /** Where the single sign-on's sign-out page is, if the sign-in said. */
  async endSessionUrl(): Promise<string | null> {
    await this.ensureLoaded();
    return this.session?.endSessionUrl ?? null;
  }

  /** This sign-in's family on the server (B3), if the server named it. */
  async sessionId(): Promise<string | null> {
    await this.ensureLoaded();
    return this.session?.sessionId ?? null;
  }

  private async keep(
    tokens: { access_token: string; refresh_token?: string | null; access_expires_at: number; session_id?: string | null },
    extra: Partial<StoredSession> = {},
    server: string = this.base(),
  ): Promise<void> {
    const refreshToken = tokens.refresh_token ?? this.session?.refreshToken;
    if (!refreshToken) throw new ApiError("The server did not return a session.", 500);
    this.access = { token: tokens.access_token, expiresAt: tokens.access_expires_at };
    this.session = {
      refreshToken,
      endSessionUrl: this.session?.endSessionUrl ?? null,
      sessionId: tokens.session_id ?? this.session?.sessionId ?? null,
      ...extra,
      // The server that answered, which the session belongs to.
      server,
    };
    this.loaded = true;
    await this.store.save(this.session);
  }

  /**
   * The known-device token kept for `server`, or undefined. An unreadable
   * Keychain is no reason to refuse a sign-in: without the token the server
   * only counts the try as an unknown device's, which is what every phone
   * got before it had one.
   */
  private async knownDeviceOf(server: string): Promise<string | undefined> {
    try {
      return (await this.knownDevices.load(server)) || undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Keeps the token a sign-in's answer handed over, for `server` (the one
   * that answered). Called after stillSame, so an answer a sign-out or a
   * change of server overtook keeps nothing. A failed write leaves the
   * sign-in as it is: the session is already kept, and the next sign-in only
   * counts as a new device's.
   */
  private async keepKnownDevice(server: string, token: string | null | undefined): Promise<void> {
    if (!token) return;
    try {
      await this.knownDevices.save(server, token);
    } catch {
      // See above: the sign-in stands without it.
    }
  }

  /** Forget the session on this phone (sign-out's last step, or a session the server ended). */
  async forget(): Promise<void> {
    // A refresh still on its way when this ran must not keep its answer (and sign in again by itself).
    this.forgotten += 1;
    this.session = null;
    this.access = null;
    this.loaded = true;
    await this.store.clear();
  }

  private async rawFetch(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetchImpl(url, init);
    } catch (error) {
      if (isAbortError(error)) throw new AbortedError();
      throw new NetworkError(undefined, error);
    }
  }

  private async errorFrom(response: Response): Promise<ApiError> {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // Not JSON (a proxy's error page): the status text stands in.
    }
    const parsed = parseErrorBody(body);
    const requestId = parsed.requestId ?? response.headers.get("X-Request-ID") ?? undefined;
    // Report an issue (features/help) carries the last error's id, never its message.
    noteApiError(response.status, requestId, parsed.code);
    return new ApiError(parsed.message || response.statusText || `Request failed (${response.status})`, response.status, parsed.code, requestId);
  }

  private async postJson(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
    return this.rawFetch(this.url(path), {
      method: "POST",
      headers: { ...CLIENT_HEADER, ...this.extraHeaders(), ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "omit",
    });
  }

  private async bodyOf(response: Response): Promise<unknown> {
    if (!response.ok) throw await this.errorFrom(response);
    return response.json().catch(() => null);
  }

  private tokensIn(body: unknown) {
    const parsed = tokenResponseSchema.safeParse(body);
    if (!parsed.success) throw new ApiError("The server sent a session the app can't read.", 500);
    return parsed.data;
  }

  /**
   * "Other ways to sign in": email and password, the desktop app's sign-in
   * (5 a minute on the server). With the phone's label the server makes an
   * app session (B3: 365 days, device-bound), the same as an SSO sign-in's.
   */
  async signInWithPassword(email: string, password: string, deviceLabel?: string): Promise<void> {
    const started = this.moment();
    // This server's own token only (read for started.server): one server's is never sent to another.
    const knownDevice = await this.knownDeviceOf(started.server);
    const body = await this.bodyOf(
      await this.postJson("/auth/desktop/login", { email: email.trim(), password, device_label: deviceLabel, known_device: knownDevice }),
    );
    const tokens = this.tokensIn(body);
    this.stillSame(started);
    await this.keep(tokens, { endSessionUrl: null }, started.server);
    await this.keepKnownDevice(started.server, tokens.known_device);
  }

  /** The server and the sign-out count now, when a sign-in, a refresh or a request starts (changedSince, stillSame). */
  moment(): ApiMoment {
    return { server: this.base(), generation: this.forgotten };
  }

  /** Whether the server changed (Change server) or the phone was signed out (a change of server signs out first) since `started`. */
  changedSince(started: ApiMoment): boolean {
    return started.server !== this.base() || started.generation !== this.forgotten;
  }

  /**
   * Throws ServerChangedError when the server changed or the phone was signed
   * out since `started`: a sign-in's answer belongs to the server it was sent
   * to, and kept now it would be used against the new one (its access token
   * sent there, its refresh token too); a request made for one server is never
   * sent to another, nor with another session's token. As refreshOnce drops a
   * refresh's answer. `message` says what was dropped (a sign-in by default).
   */
  stillSame(started: ApiMoment, message?: string): void {
    if (this.changedSince(started)) throw new ServerChangedError(message);
  }

  /**
   * Single sign-on (B1): spends the one-time code the sign-in sheet brought
   * back, with the PKCE verifier behind the challenge it was started with.
   * The answer is RefreshTokenResponse plus the single sign-on's sign-out page
   * (AppSessionResponse in openapi.json); a refused code is a 400 whose
   * detail is a code features/auth/reasons.ts words.
   */
  async signInWithSsoCode(code: string, verifier: string, deviceLabel: string): Promise<void> {
    const started = this.moment();
    const body = await this.bodyOf(await this.postJson("/api/v1/auth/oidc/app/exchange", { code, verifier, device_label: deviceLabel }));
    const parsed = appSessionSchema.safeParse(body);
    if (!parsed.success) throw new ApiError("The server sent a session the app can't read.", 500);
    this.stillSame(started);
    const said = parsed.data.end_session_url;
    const endSessionUrl = typeof said === "string" && said.startsWith("https://") ? said : null;
    await this.keep(parsed.data, { endSessionUrl }, started.server);
    // The exchange takes no token (soloclef_api StartPhoneSession) but hands a new one back: kept, so the next
    // password sign-in on this phone is a known device's too.
    await this.keepKnownDevice(started.server, parsed.data.known_device);
  }

  /** The e2e build's way in: a refresh token handed over by the test run (src/app/e2e-signin.tsx). */
  async adoptRefreshToken(refreshToken: string): Promise<void> {
    this.access = null;
    this.session = { refreshToken, endSessionUrl: null, sessionId: null, server: this.base() };
    this.loaded = true;
    await this.store.save(this.session);
  }

  /** Ends this phone's session on the server (best effort: offline, it simply expires there). */
  async revoke(): Promise<void> {
    await this.ensureLoaded();
    const refreshToken = this.session?.refreshToken;
    if (!refreshToken) return;
    try {
      await this.postJson("/auth/jwt/revoke", { refresh_token: refreshToken });
    } catch {
      // No connection: the token runs out on the server.
    }
  }

  /** Ends every session of this account, on every device (needs the server: throws when it can't be reached). */
  async signOutEverywhere(): Promise<void> {
    await this.ensureLoaded();
    const token = await this.accessToken().catch(() => null);
    const response = await this.postJson(
      "/auth/jwt/logout-all",
      { refresh_token: this.session?.refreshToken ?? null },
      token ? { Authorization: `Bearer ${token}` } : {},
    );
    if (!response.ok) throw await this.errorFrom(response);
  }

  /** A fresh access token now, shared by everyone who asks while it is on its way. */
  private refresh(): Promise<RefreshOutcome> {
    if (!this.refreshing) {
      this.refreshing = this.refreshWithRetry().finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  private async refreshWithRetry(): Promise<RefreshOutcome> {
    const started = this.moment();
    const first = await this.refreshOnce();
    if (first.kind !== "failed") return first;
    // Signed out, or the server changed (a change of server's sign-out cut this refresh off), during the
    // attempt or the wait: never tried again, which would send whatever session exists by then.
    if (this.changedSince(started)) return first;
    await this.sleep(REFRESH_RETRY_MS);
    if (this.changedSince(started)) return first;
    return this.refreshOnce();
  }

  private async refreshOnce(): Promise<RefreshOutcome> {
    await this.ensureLoaded();
    const refreshToken = this.session?.refreshToken;
    if (!refreshToken) return { kind: "ended" };
    const started = this.moment();
    // Signed out (or the server changed) while it was on its way: whatever it says, the answer was the old
    // session's. It keeps nothing, and a refusal (400, 401) ends nothing: the session now is another one.
    const dropped = (): RefreshOutcome => ({ kind: "failed", error: new ServerChangedError(NOT_SENT) });
    let response: Response;
    try {
      response = await this.postJson("/auth/jwt/refresh", { refresh_token: refreshToken });
    } catch (error) {
      return { kind: "failed", error: error instanceof Error ? error : new NetworkError() };
    }
    if (this.changedSince(started)) return dropped();
    if (response.status === 400 || response.status === 401) return { kind: "ended" };
    try {
      const tokens = this.tokensIn(await this.bodyOf(response));
      if (this.changedSince(started)) return dropped();
      await this.keep(tokens, {}, started.server);
      return { kind: "ok" };
    } catch (error) {
      return { kind: "failed", error: error instanceof Error ? error : new ApiError("Refresh failed", response.status) };
    }
  }

  private async ended(): Promise<SessionExpiredError> {
    await this.forget();
    this.onSessionEnded?.();
    return new SessionExpiredError();
  }

  /**
   * The token a refresh brought, for whoever asked at `asked`. A sign-out or a
   * change of server since then hands out nothing and ends nothing: the
   * session now is not the one asked about (ServerChangedError).
   */
  private async settle(outcome: RefreshOutcome, asked: ApiMoment): Promise<string> {
    if (outcome.kind === "failed") throw outcome.error;
    this.stillSame(asked, NOT_SENT);
    if (outcome.kind === "ended") throw await this.ended();
    if (!this.access) throw await this.ended();
    return this.access.token;
  }

  /** A usable access token, refreshed ahead of expiry. Throws SessionExpiredError when signed out. */
  async accessToken(): Promise<string> {
    await this.ensureLoaded();
    if (!this.session) throw new SessionExpiredError();
    const nowSeconds = this.now() / 1000;
    if (this.access && this.access.expiresAt - REFRESH_AHEAD_SECONDS > nowSeconds) return this.access.token;
    const asked = this.moment();
    return this.settle(await this.refresh(), asked);
  }

  /**
   * A new access token even if the one held looks good: something other than
   * this client was refused with it. The same one shared
   * refresh; a refresh refused with 400/401 ends the session as anywhere else.
   */
  async freshAccessToken(): Promise<string> {
    await this.ensureLoaded();
    if (!this.session) throw new SessionExpiredError();
    this.access = null;
    const asked = this.moment();
    return this.settle(await this.refresh(), asked);
  }

  /**
   * Headers for native loaders that fetch on their own (images, downloads, the
   * phone's transfer service for an upload). `fresh` drops the access token
   * held in memory first: a loader that was answered 401 asks for a new one.
   */
  async authHeaders(fresh = false, read?: { signal?: AbortSignal | null }): Promise<Record<string, string>> {
    if (fresh) this.access = null;
    // A download (a read) waits for the token no longer than READ_ANSWER_MS, as fetchAuthed's reads do.
    const token = read ? await tokenWithin(this.accessToken(), read.signal) : await this.accessToken();
    return { ...CLIENT_HEADER, ...this.extraHeaders(), Authorization: `Bearer ${token}` };
  }

  /**
   * An authenticated request returning the raw response (streams, files). A
   * 401 is refreshed once and resent once. The request belongs to the server
   * and the session of the moment it starts: a sign-out or a change of server
   * since then (while it waits for its token, on its way, or between a 401
   * and its resend) fails it with ServerChangedError and it is not sent
   * (again), so a request made for one server never reaches another, nor goes
   * with another session's token; a 401 the old session met then ends nothing.
   */
  async fetchAuthed(path: string, init: RequestInit = {}, fetchImpl: FetchLike = (url, requestInit) => this.rawFetch(url, requestInit)): Promise<Response> {
    const read = (init.method ?? "GET").toUpperCase() === "GET";
    const started = this.moment();
    const url = this.url(path);
    const send = async (token: string) => {
      this.stillSame(started, NOT_SENT);
      const headers = new Headers(init.headers);
      for (const [key, value] of Object.entries({ ...CLIENT_HEADER, ...this.extraHeaders() })) headers.set(key, value);
      headers.set("Authorization", `Bearer ${token}`);
      // A read gives up when no answer has begun after READ_ANSWER_MS; the caller's own signal still stops it, then and later.
      const deadline = read ? answerDeadline(init.signal) : null;
      try {
        return await fetchImpl(url, { ...init, headers, credentials: "omit", signal: deadline?.signal ?? init.signal });
      } catch (error) {
        if (deadline?.expired()) throw new NetworkError(undefined, error);
        if (error instanceof NetworkError || error instanceof AbortedError) throw error;
        if (isAbortError(error)) throw new AbortedError();
        throw new NetworkError(undefined, error);
      } finally {
        deadline?.answered();
      }
    };
    // A read waits for the token (a cold start's refresh, one after expiry or a 401) no longer than READ_ANSWER_MS either.
    const token = (pending: Promise<string>) => (read ? tokenWithin(pending, init.signal) : pending);
    const first = await send(await token(this.accessToken()));
    if (first.status !== 401) return first;
    // Refused with a session that has gone since: not refreshed, and not sent again with whatever session exists now.
    this.stillSame(started, NOT_SENT);
    this.access = null;
    const second = await send(await token(this.refresh().then((outcome) => this.settle(outcome, started))));
    if (second.status !== 401) return second;
    // Refused again: the session has ended, unless it is no longer the one the request went with.
    this.stillSame(started, NOT_SENT);
    throw await this.ended();
  }

  /** A JSON request with typed errors. */
  async request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
    const { method = "GET", body, signal, headers = {} } = options;
    const init: RequestInit = { method, signal, headers: { Accept: "application/json", ...headers } };
    if (body !== undefined) {
      if (typeof FormData !== "undefined" && body instanceof FormData) {
        init.body = body;
      } else if (typeof body === "string") {
        init.body = body;
      } else {
        init.body = JSON.stringify(body);
        (init.headers as Record<string, string>)["Content-Type"] = "application/json";
      }
    }
    const response = await this.fetchAuthed(path, init);
    if (!response.ok) throw await this.errorFrom(response);
    if (response.status === 204) return null as T;
    const text = await response.text();
    if (!text) return null as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new ApiError("The server sent an answer the app can't read.", response.status);
    }
  }
}

/** A signal that ends a read with no answer after READ_ANSWER_MS, and ends it too when the caller's signal does. */
function answerDeadline(outer: AbortSignal | null | undefined): { signal: AbortSignal; expired: () => boolean; answered: () => void } {
  const controller = new AbortController();
  let expired = false;
  if (outer?.aborted) controller.abort();
  else outer?.addEventListener("abort", () => controller.abort(), { once: true });
  const timer = setTimeout(() => {
    expired = true;
    controller.abort();
  }, READ_ANSWER_MS);
  return { signal: controller.signal, expired: () => expired, answered: () => clearTimeout(timer) };
}

/**
 * The token `pending` brings, waited for no longer than READ_ANSWER_MS (then
 * a lost connection) or until the caller's signal ends the read. `pending`
 * itself carries on: the shared refresh is never cancelled or sent again
 * (refresh tokens are single use), and a session it ends is still ended.
 */
function tokenWithin(pending: Promise<string>, outer: AbortSignal | null | undefined): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      stop();
      reject(new NetworkError());
    }, READ_ANSWER_MS);
    const onAbort = () => {
      stop();
      reject(new AbortedError());
    };
    const stop = () => {
      clearTimeout(timer);
      outer?.removeEventListener("abort", onAbort);
    };
    if (outer?.aborted) onAbort();
    else outer?.addEventListener("abort", onAbort, { once: true });
    pending.then(
      (token) => {
        stop();
        resolve(token);
      },
      (error: unknown) => {
        stop();
        reject(error);
      },
    );
  });
}
