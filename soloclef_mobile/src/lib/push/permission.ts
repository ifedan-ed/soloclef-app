// When the app asks to send notifications (plan §6, docs/limits.md
// "Interface"): after the first answer or the first Studio output, once,
// never at launch. A tap on "Allow notifications" under More → Notifications
// asks straight away. Granted, the phone is registered (register.ts).
import { readPref, writePref } from "../storage/prefs";
import { pushNative, type PermissionState, type PushNative } from "./native";
import { syncPushRegistration } from "./register";

/** Remembered once the app has asked (lib/storage/prefs.ts), so it never asks twice by itself. */
export const ASKED_PREF = "push.asked";

/** What earns the one ask: the first answer, or the first output. docs/limits.md, "Interface". */
export type AskReason = "answer" | "output";

export type PermissionDeps = {
  native: Pick<PushNative, "available" | "permission" | "requestPermission">;
  asked: () => Promise<boolean>;
  markAsked: () => Promise<void>;
  register: () => Promise<unknown>;
};

export const defaultDeps: PermissionDeps = {
  native: pushNative,
  asked: async () => (await readPref<boolean>(ASKED_PREF)) === true,
  markAsked: () => writePref(ASKED_PREF, true),
  register: () => syncPushRegistration(),
};

export type PushStatus = PermissionState | "unavailable";

export async function pushStatus(deps: PermissionDeps = defaultDeps): Promise<PushStatus> {
  if (!deps.native.available) return "unavailable";
  return deps.native.permission();
}

/** Ask now (a tap on Allow notifications). Granted, this phone is registered. */
export async function askPushPermission(deps: PermissionDeps = defaultDeps): Promise<PushStatus> {
  if (!deps.native.available) return "unavailable";
  await deps.markAsked();
  const state = await deps.native.requestPermission();
  if (state === "granted") await deps.register();
  return state;
}

/**
 * The one ask the app makes by itself: after the first answer or output,
 * only when the phone has never been asked. Other tracks call this once
 * their first answer arrives or their first Generate starts.
 */
export async function maybeAskPushPermission(_reason: AskReason, deps: PermissionDeps = defaultDeps): Promise<PushStatus | "not-asked"> {
  if (!deps.native.available) return "unavailable";
  if ((await deps.native.permission()) !== "undetermined") return "not-asked";
  if (await deps.asked()) return "not-asked";
  return askPushPermission(deps);
}
