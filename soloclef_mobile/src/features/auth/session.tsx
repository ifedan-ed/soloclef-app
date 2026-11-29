// Who is signed in on this phone. Signing out, here or by the server ending
// the session, runs the cleanups in their order (signOutSteps.ts) and lands
// on "You have signed out." (the person chose it) or on sign-in with a line
// saying the session ended. Nothing signs in again by itself. When the server
// ended it, the changes made offline that it never got are first sealed for
// that account (lib/outbox/held.ts), not wiped. Changing the server signs out
// of the old one the same way first (features/server/changeServer.ts) and
// lands on the new one's sign-in.
import { useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform } from "react-native";

import { api } from "../../lib/api/instance";
import { defaultServerUrl, serverUrl } from "../../lib/api/server";
import { ME_KEY } from "../../lib/api/queryKeys";
import { holdUnsaved } from "../../lib/outbox/held";
import { forgetLastError } from "../../lib/errors/lastError";
import { pushNative } from "../../lib/push/native";
import { forgetLeftovers } from "../../lib/storage/secure";
import { SESSION_KEY } from "../../lib/storage/session";
import { sheets } from "../../ui/sheets/sheetQueue";
import { lockState } from "../appLock/lockState";
import { changeServer, changeServerDeps } from "../server/changeServer";
import { keptSignInOptions } from "./signInOptions";
import { onSignOut, runSignOut, signingOut } from "./signOutSteps";

export type SignedOutReason = "chosen" | "ended" | "deleted" | null;

export type SignOutOptions = {
  /** End every session of this account, on every device (needs the server). */
  everywhere?: boolean;
  /** Android: also end the single sign-on's session in Chrome (its sign-out page in a Custom Tab). */
  sso?: boolean;
};

type Session = {
  ready: boolean;
  signedIn: boolean;
  /** Why the sign-in screen is showing: the person signed out, or the server ended the session. */
  reason: SignedOutReason;
  /** After a sign-in through lib/api/client.ts has kept a session. */
  completeSignIn: () => void;
  signOut: (options?: SignOutOptions) => Promise<void>;
  /** After DELETE /users/me: the server has revoked every token; the phone cleans up and says the account is gone. */
  accountDeleted: () => Promise<void>;
  /** "Sign in again": from "You have signed out." to the sign-in options. */
  clearReason: () => void;
  /**
   * Another server (an https origin checked by features/server/serverCheck.ts,
   * or null for the default): signs out of the old one and clears what was
   * kept from it first, then shows the new one's sign-in.
   */
  changeServer: (next: string | null) => Promise<void>;
};

const Ctx = createContext<Session | null>(null);

// The session's own steps: revoke it on the server, and forget it last.
onSignOut("revoke", () => api.revoke());
onSignOut("secure", () => api.forget());
// Report an issue's last error id belongs to the account that met it.
onSignOut("cache", () => forgetLastError());

/** Whether this platform has an SSO session to end after signing out (plan §4.4: Android only; iPhone's sheet was private). */
export const SSO_SIGN_OUT_OFFERED = Platform.OS === "android";

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [reason, setReason] = useState<SignedOutReason>(null);

  const queryClient = useQueryClient();
  const ended = useCallback(async () => {
    // A sign-out already running (its revoke made a refresh fail): that one finishes and says why.
    if (signingOut()) return;
    // Nobody chose this sign-out, so nothing typed offline is wiped with it: it is sealed for this
    // account and comes back at its next sign-in (lib/outbox/held.ts).
    const accountId = queryClient.getQueryData<{ id?: string }>(ME_KEY)?.id;
    if (accountId) await holdUnsaved(accountId).catch(() => null);
    // The server refused the refresh: nothing left to revoke there.
    await runSignOut(["revoke"]);
    setSignedIn(false);
    setReason("ended");
  }, [queryClient]);

  useEffect(() => {
    api.setSessionEndedHandler(() => {
      void ended();
    });
    (async () => {
      await forgetLeftovers([SESSION_KEY]);
      const has = await api.hasSession();
      // Signed out: what the server said last about signing in is read before the splash goes, so the
      // sign-in screen's first frame draws it rather than the guess (signInOptions.ts).
      if (!has) await keptSignInOptions(serverUrl()).catch(() => null);
      setSignedIn(has);
      setReady(true);
    })();
    return () => api.setSessionEndedHandler(undefined);
  }, [ended]);

  const completeSignIn = useCallback(() => {
    // Signing in just proved who this is: App lock (when on) starts open.
    lockState.markUnlocked();
    // A push tapped while signed out (the sign-in screen opened) belongs to no one now: never followed.
    if (pushNative.available) pushNative.clearLastTap().catch(() => {});
    setReason(null);
    setSignedIn(true);
  }, []);

  const signOut = useCallback(async (options: SignOutOptions = {}) => {
    // Everywhere needs the server; a failure throws here, and the person stays signed in.
    if (options.everywhere) await api.signOutEverywhere();
    const ssoPage = options.sso && SSO_SIGN_OUT_OFFERED ? await api.endSessionUrl() : null;
    await runSignOut();
    setSignedIn(false);
    setReason("chosen");
    if (ssoPage) sheets.whenClear(() => void WebBrowser.openBrowserAsync(ssoPage).catch(() => {}));
  }, []);

  const accountDeleted = useCallback(async () => {
    // Nothing left to revoke: deleting the account revoked every token on the server.
    await runSignOut(["revoke"]);
    setSignedIn(false);
    setReason("deleted");
  }, []);

  const clearReason = useCallback(() => setReason(null), []);

  const moveServer = useCallback(async (next: string | null) => {
    if ((await changeServer(next, changeServerDeps(defaultServerUrl))) === "same") return;
    setSignedIn(false);
    setReason(null);
  }, []);

  const value = useMemo(
    () => ({ ready, signedIn, reason, completeSignIn, signOut, accountDeleted, clearReason, changeServer: moveServer }),
    [ready, signedIn, reason, completeSignIn, signOut, accountDeleted, clearReason, moveServer],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
