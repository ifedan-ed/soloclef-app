// Whether an address is a Soloclef server the app can sign in to, before it
// is chosen: one public, read-only request, GET /api/v1/sign-in-options
// (backend app/sign_in_options), which every Soloclef server answers with
// `service: "soloclef"` and its ways to sign in. No session, no cookies,
// nothing about the person is sent.
//
// - No answer (no connection, a name that doesn't resolve, a refused
//   connection, a certificate the phone doesn't trust, or nothing within
//   SERVER_CHECK_TIMEOUT_MS): "Couldn't reach <host>."
// - A 5xx (a Soloclef behind a proxy that is down): "<host> isn't answering
//   right now", since it may well be one.
// - Anything else that isn't that answer (a 404, a web page, another JSON):
//   "<host> isn't a Soloclef server." A Soloclef server too old to have the
//   route says the same: it needs updating before the app can use it.
// - An answer from another address (the server sent the app on: a redirect to
//   another host): refused, naming that host, since every call after it would
//   be sent on too.
// docs/auth.md, "The server"; docs/limits.md, "Sign-in".
import { serverHost } from "../../lib/api/server";
import { parseSignInOptions, SIGN_IN_OPTIONS_PATH, type SignInOptions } from "../auth/signInOptions";

/** The check gives up after 10 s with no answer ("Couldn't reach …"). docs/limits.md, "Sign-in". */
export const SERVER_CHECK_TIMEOUT_MS = 10_000;

export type ServerCheck =
  | { ok: true; options: SignInOptions }
  | { ok: false; problem: "unreachable" | "not-soloclef" | "elsewhere"; message: string };

export type CheckOptions = {
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
};

const originOf = (url: string) => /^(https?:\/\/[^/?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? null;

export async function checkServer(server: string, { fetchImpl = (url, init) => fetch(url, init), timeoutMs = SERVER_CHECK_TIMEOUT_MS }: CheckOptions = {}): Promise<ServerCheck> {
  const host = serverHost(server);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetchImpl(`${server}${SIGN_IN_OPTIONS_PATH}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    return { ok: false, problem: "unreachable", message: `Couldn't reach ${host}. Check the address and your connection.` };
  }
  try {
    const landed = typeof response.url === "string" && response.url ? originOf(response.url) : null;
    if (landed && landed !== originOf(server)) {
      return { ok: false, problem: "elsewhere", message: `${host} sends the app on to ${landed.replace(/^https?:\/\//, "")}. Enter that address instead.` };
    }
    if (response.status >= 500) return { ok: false, problem: "unreachable", message: `${host} isn't answering right now (${response.status}). Try again shortly.` };
    const body: unknown = response.ok ? await response.json().catch(() => null) : null;
    const options = parseSignInOptions(body);
    if (!options) return { ok: false, problem: "not-soloclef", message: `${host} isn't a Soloclef server.` };
    return { ok: true, options };
  } catch {
    // The answer stopped half-way, or ran past the time.
    return { ok: false, problem: "unreachable", message: `Couldn't reach ${host}. Check the address and your connection.` };
  } finally {
    clearTimeout(timer);
  }
}

/** For the sign-in screen: the server's options, or null when it can't say (the screen keeps what it had). */
export async function fetchSignInOptions(server: string): Promise<SignInOptions | null> {
  const checked = await checkServer(server);
  return checked.ok ? checked.options : null;
}
