// App lock (plan decision 13): Face ID, Touch ID or the phone's fingerprint
// before the app shows anything, off by default. Kept on this phone
// (lib/storage/prefs.ts): a lock is this phone's, not the account's. The
// gate itself is LockGate.tsx; what is here decides without a phone.
export const LOCK_ENABLED_PREF = "appLock.enabled";
export const LOCK_GRACE_PREF = "appLock.graceSeconds";
export const LOCK_BLUR_PREF = "appLock.blur";

/** How long the app may be away before it locks again: at once, 1 minute or 5 minutes. docs/limits.md, "Interface". */
export const GRACE_OPTIONS = [0, 60, 300] as const;
export type GraceSeconds = (typeof GRACE_OPTIONS)[number];
/** The default once the lock is on: 1 minute (`60` s). docs/limits.md, "Interface". */
export const DEFAULT_GRACE_SECONDS: GraceSeconds = 60;

export const GRACE_LABELS: Record<GraceSeconds, string> = { 0: "At once", 60: "After 1 minute", 300: "After 5 minutes" };

/**
 * Whether the app must lock now: it is on, and the app was away (in the
 * background, or not yet started: `awayAt` null) longer than the grace.
 * A cold start with the lock on always locks.
 */
export function shouldLock(enabled: boolean, awayAt: number | null, now: number, graceSeconds: number): boolean {
  if (!enabled) return false;
  if (awayAt === null) return true;
  return now - awayAt >= graceSeconds * 1000;
}

/** The lock's name on this phone, from what it can do. */
export function lockName(types: readonly ("fingerprint" | "facial" | "iris")[], platform: string): string {
  if (types.includes("facial")) return platform === "ios" ? "Face ID" : "Face unlock";
  if (types.includes("fingerprint")) return platform === "ios" ? "Touch ID" : "Fingerprint";
  if (types.includes("iris")) return "Iris unlock";
  return "The phone's passcode";
}
