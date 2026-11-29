// Changing the server, cleanly: nothing kept from one server may ever show
// against another, or be sent to it. In this order:
//
//   1. the whole sign-out (features/auth/signOutSteps.ts), signed in or not:
//      this phone's push token off the old server and its session revoked
//      there while it still works, then the saved cache, drafts
//      and outbox, cached and kept-offline files, and the session in
//      SecureStore. Signed out, the steps find little left and do no harm;
//   2. the changes a forced sign-out kept for an account of the old server
//      (lib/outbox/held.ts), which no account of another server may get;
//   3. the old servers' kept sign-in options, and the ids of the outputs
//      this phone started there (lib/studio/notify.ts), which a sign-out on
//      the same server keeps;
//   4. any session kept under the new server's own key
//      (lib/storage/session.ts): never one of this choice (the change's
//      sign-out cleared the old server's, and nobody has signed in to the
//      new one yet), but one left by an earlier install, since the iPhone's
//      Keychain outlives a deleted app. Not removed, the change fails;
//   5. only then the new choice, kept (lib/api/server.ts).
//
// Cut short between 1 and 5 (the app killed), the old server is still the
// chosen one and the phone is signed out of it. A session that somehow
// survives is never sent to another server: each server's is kept under its
// own key, and it names its server (lib/api/client.ts, StoredSession.server).
// The address is checked before any of this (serverCheck.ts); the default
// server needs no check.
import { keepServerChoice, serverUrl } from "../../lib/api/server";
import { discardHeld } from "../../lib/outbox/held";
import { forgetSessionOf } from "../../lib/storage/session";
import { dropStartedOutputs } from "../../lib/studio/notify";
import { forgetSignInOptions } from "../auth/signInOptions";
import { runSignOut } from "../auth/signOutSteps";

export type ChangeServerDeps = {
  current: () => string;
  signOut: () => Promise<unknown>;
  discardHeld: () => Promise<void>;
  forgetSignInOptions: (except: string) => Promise<void>;
  /** What else this phone keeps per server past a sign-out (the outputs it started there). */
  forgetServerKept: () => Promise<void>;
  /** Whatever session is kept under this server's own key (a leftover of an earlier install). */
  forgetSessionOf: (server: string) => Promise<void>;
  keep: (url: string | null) => Promise<void>;
  /** The server `null` means: the default. */
  defaultUrl: () => string;
};

export const changeServerDeps = (defaultUrl: () => string): ChangeServerDeps => ({
  current: serverUrl,
  signOut: () => runSignOut(),
  discardHeld: () => discardHeld(),
  forgetSignInOptions,
  forgetServerKept: dropStartedOutputs,
  forgetSessionOf,
  keep: keepServerChoice,
  defaultUrl,
});

/** Moves the app to `next` (an https origin from address.ts, or null for the default). "same": nothing to do. */
export async function changeServer(next: string | null, deps: ChangeServerDeps): Promise<"changed" | "same"> {
  const target = next ?? deps.defaultUrl();
  if (target === deps.current()) return "same";
  await deps.signOut();
  await deps.discardHeld().catch(() => {});
  await deps.forgetSignInOptions(target).catch(() => {});
  await deps.forgetServerKept().catch(() => {});
  await deps.forgetSessionOf(target);
  await deps.keep(next);
  return "changed";
}
