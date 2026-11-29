// What the sign-in screen offers, as the server says: its single sign-on
// (the button's words and the provider's name), the password form, Forgot
// password, and Request access or Create an account. Read from the server's
// public GET /api/v1/sign-in-options (backend app/sign_in_options, the same
// settings its website's login page is drawn from), so nothing here names any
// one server's provider: notes.danvics.com answers "Continue with Danvics SSO".
//
// Kept per server on this phone (prefs "sign-in-options:<server>"), so the
// screen draws at once on later starts and offline, and read again each time
// the sign-in screen shows. Until a server has answered once the app offers
// every way under the website's own default words (GUESSED_SIGN_IN), and the
// server refuses what it doesn't take; that is what a server older than the
// route shows too. Nothing waits for the answer: the screen is drawn with
// what is known, and changes in place when the server says otherwise.
// docs/auth.md, "The server"; docs/limits.md, "Sign-in".
import { useEffect, useState } from "react";

import { readPref, removePrefs, writePref } from "../../lib/storage/prefs";
import { GENERIC_PROVIDER } from "./reasons";

export type SignInOptions = {
  /** The server's single sign-on, when it has one the app may use. */
  sso: { label: string; name: string } | null;
  password: boolean;
  forgotPassword: boolean;
  /** New accounts may be made on the website (Create an account); else Request access. */
  signUp: boolean;
};

/** The path every Soloclef server answers, signed in or not. */
export const SIGN_IN_OPTIONS_PATH = "/api/v1/sign-in-options";

/** Every way, in the website's default words: until the server has said (or when it can't). */
export const GUESSED_SIGN_IN: SignInOptions = {
  sso: { label: "Continue with single sign-on", name: GENERIC_PROVIDER },
  password: true,
  forgotPassword: true,
  signUp: false,
};

/** The server's words for its button and its provider are shown up to 60 and 40 characters (a longer one is cut). docs/limits.md, "Sign-in". */
export const SSO_LABEL_MAX = 60;
export const SSO_NAME_MAX = 40;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");

/** The server's answer as the app uses it; null when it is not a Soloclef server's (no `service: "soloclef"`). */
export function parseSignInOptions(body: unknown): SignInOptions | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b.service !== "soloclef") return null;
  const sso = b.sso && typeof b.sso === "object" ? (b.sso as Record<string, unknown>) : null;
  const label = text(sso?.label, SSO_LABEL_MAX);
  const name = text(sso?.name, SSO_NAME_MAX);
  // `app: false`: the server doesn't let its sign-in come back to this app (OIDC_APP_REDIRECTS).
  const usable = sso && sso.app !== false && label;
  const password = b.password === true;
  return {
    sso: usable ? { label, name: name || GENERIC_PROVIDER } : null,
    password,
    forgotPassword: password && b.forgot_password === true,
    signUp: password && b.sign_up === true,
  };
}

const prefKey = (server: string) => `sign-in-options:${server}`;

// What each server said last, also held in memory once read or written in
// this run, so a screen drawn again (the sign-in screen after a change of
// server, the Sign-out sheet) has it in its first frame.
const remembered = new Map<string, SignInOptions>();

export async function keptSignInOptions(server: string): Promise<SignInOptions | null> {
  const kept = await readPref<unknown>(prefKey(server));
  const options = kept && typeof kept === "object" ? (kept as SignInOptions) : null;
  if (options) remembered.set(server, options);
  return options;
}

export function keepSignInOptions(server: string, options: SignInOptions): Promise<void> {
  remembered.set(server, options);
  return writePref(prefKey(server), options);
}

/** Every server's kept options but `except`'s (a change of server: what was kept from the old one goes). */
export function forgetSignInOptions(except?: string): Promise<void> {
  for (const server of [...remembered.keys()]) if (server !== except) remembered.delete(server);
  return removePrefs((key) => key.startsWith("sign-in-options:") && key !== (except ? prefKey(except) : ""));
}

/**
 * The options for `server`, never waited for: at once what it said last (kept
 * on this phone), or the guess (GUESSED_SIGN_IN) while it has never answered;
 * then, in place, what it answers now (`fetchOptions`, which
 * features/server/serverCheck.ts makes), kept for next time. A server that
 * can't be asked leaves what is drawn. So the sign-in screen and the Sign-out
 * sheet draw their buttons at once, as the app always has: a server slow to
 * answer (up to the check's 10 s) never holds the sign-in screen, and nothing
 * pops in once it answers but what it changed.
 */
export function useSignInOptions(server: string, fetchOptions: (server: string) => Promise<SignInOptions | null>): SignInOptions {
  const [seen, setSeen] = useState<{ server: string; options: SignInOptions; fresh: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const kept = await keptSignInOptions(server).catch(() => null);
      if (live && kept) setSeen((s) => (s?.server === server && s.fresh ? s : { server, options: kept, fresh: false }));
      const fresh = await fetchOptions(server).catch(() => null);
      if (!live || !fresh) return;
      void keepSignInOptions(server, fresh).catch(() => {});
      setSeen({ server, options: fresh, fresh: true });
    })();
    return () => {
      live = false;
    };
  }, [server, fetchOptions]);
  return seen?.server === server ? seen.options : (remembered.get(server) ?? GUESSED_SIGN_IN);
}
