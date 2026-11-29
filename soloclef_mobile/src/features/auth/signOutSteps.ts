// Signing out leaves nothing of the person on the phone, in this order (plan
// §4.4), whoever asked for it (the person, or the server ending the session):
//
//   1. streams  stop every chat stream and forget it, and close the change
//               stream (lib/live/runtime.ts)
//   2. push     remove this phone's push token from the server, while the
//               session still works (before revoke: after it, the request
//               would need a refresh with the token just revoked)
//   3. revoke   end this phone's refresh token on the server
//   4. cache    the saved cache, drafts and outbox (and what an older
//               build's Zero left, lib/live/zeroLeftovers.ts)
//   5. files    cached downloads and Keep offline files
//   6. secure   SecureStore: the session itself, last
//
// Each feature registers its own cleanup under its step (onSignOut). A
// cleanup that fails doesn't stop the ones after it. One sign-out runs at a
// time: a second ask while one runs (the server ending the session in the
// middle of a chosen sign-out) waits for it instead of starting another.
//
// A session the server ended (a refresh refused) skips revoke, and its push
// step can't reach the server any more: the server itself forgets the push
// tokens of a sign-in it ends (backend app/utils/refresh_tokens.py; the app
// registers its token with its sign-in, lib/push/register.ts). docs/push.md.
export const SIGN_OUT_ORDER = ["streams", "push", "revoke", "cache", "files", "secure"] as const;
export type SignOutStep = (typeof SIGN_OUT_ORDER)[number];

type Cleanup = () => Promise<void> | void;
const registry = new Map<SignOutStep, Set<Cleanup>>();

export function onSignOut(step: SignOutStep, fn: Cleanup): () => void {
  const set = registry.get(step) ?? new Set<Cleanup>();
  set.add(fn);
  registry.set(step, set);
  return () => {
    set.delete(fn);
  };
}

let running: Promise<SignOutStep[]> | null = null;

/** Whether a sign-out is running now. */
export function signingOut(): boolean {
  return running !== null;
}

/**
 * Runs every cleanup, step by step; `skip` leaves steps out (a session the
 * server ended has nothing to revoke). Returns the steps that had cleanups.
 * Asked again while one runs, it waits for that one (and its steps).
 */
export function runSignOut(skip: readonly SignOutStep[] = []): Promise<SignOutStep[]> {
  if (running) return running;
  running = runSteps(skip).finally(() => {
    running = null;
  });
  return running;
}

async function runSteps(skip: readonly SignOutStep[]): Promise<SignOutStep[]> {
  const ran: SignOutStep[] = [];
  for (const step of SIGN_OUT_ORDER) {
    if (skip.includes(step)) continue;
    const fns = Array.from(registry.get(step) ?? []);
    if (fns.length) ran.push(step);
    for (const fn of fns) {
      try {
        await fn();
      } catch {
        // Keep going: what's left must still be cleared.
      }
    }
  }
  return ran;
}
