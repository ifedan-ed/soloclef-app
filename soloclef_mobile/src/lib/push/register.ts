// This phone's push token on the server (plan §6, backend B9): registered
// on every start while signed in and permission is granted, again whenever
// the system hands over a new token (watchPushToken), with this phone's
// sign-in (`session_id`, the family its sign-in named), remembered on the
// phone, and removed at sign-out (the "push" step of
// features/auth/signOutSteps.ts, before the session is revoked). When the
// server ends the session itself (Sign out on the devices list, Sign out
// everywhere, a password change), the phone can't ask any more: the server
// forgets the tokens of the sign-in it ended, so the pushes stop. Nothing
// here asks for permission: that is lib/push/permission.ts, after the first
// answer or output, never at launch. docs/push.md.
//
// Which token: an iPhone registers its own APNs device token (kind "apns")
// with the APNs environment its build was signed for, and the server pushes
// it straight through Apple; an Android phone registers its FCM registration
// token (kind "fcm"), and the server pushes it straight through Google. Both
// are the phone's own device token (getDevicePushTokenAsync): no Expo push
// token, and no third party relaying. Android hands over an FCM token only
// when the build carries the Firebase project's google-services.json
// (app.config.ts); a build without it fails here, and says so in the log. A
// sign-in holds one token on the server, so a replaced token replaces the
// old row.
//
// Each registration also says which version of the app this phone runs
// (`app_version`, lib/appVersion). Registering on every start keeps it
// current after an update, and the server compares it with the App Store's
// once a day and pushes "Soloclef 1.2.0 is out" to an iPhone on an older
// version, in place of the banner this app used to draw after asking Apple
// itself.
import { getLocales } from "expo-localization";
import { Platform } from "react-native";

import { deviceLabel } from "../../features/auth/deviceLabel";
import { onSignOut } from "../../features/auth/signOutSteps";
import { installedVersion } from "../appVersion/installedVersion";
import { api, calls } from "../api/instance";
import type { PushDevice } from "../api/endpoints";
import { readPref, removePrefs, writePref } from "../storage/prefs";
import { pushNative, type PushNative } from "./native";

/** Where the registered token is remembered on the phone (lib/storage/prefs.ts). */
export const TOKEN_PREF = "push.token";
/** The last device token the system handed over (watchPushToken), so the same one is not registered again. */
export const DEVICE_TOKEN_PREF = "push.deviceToken";

export type RegisterDeps = {
  native: Pick<PushNative, "available" | "permission" | "devicePushToken" | "apnsEnvironment" | "onTokenChanged" | "ensureChannel">;
  register: (device: PushDevice) => Promise<unknown>;
  /** This phone's sign-in on the server (B3), which the token is bound to. */
  sessionId: () => Promise<string | null>;
  unregister: (token: string) => Promise<unknown>;
  platform: string;
  /** The app's version ("1.2.0"), or null for a build whose config carries none (then none is sent). */
  appVersion: () => string | null;
  remember: (token: string | null) => Promise<void>;
  remembered: () => Promise<string | null>;
  /** The device token watchPushToken last acted on, and keeping a new one (null forgets it). */
  seenDeviceToken: () => Promise<string | null>;
  keepDeviceToken: (token: string | null) => Promise<void>;
  /** The badge to 0 and the last account's notifications cleared from the phone (native.ts forgetShown). */
  forgetShown: () => Promise<void>;
};

export const defaultDeps: RegisterDeps = {
  native: pushNative,
  register: (device) => calls.registerPushDevice(device),
  unregister: (token) => calls.unregisterPushDevice(token),
  sessionId: () => api.sessionId(),
  platform: Platform.OS,
  appVersion: installedVersion,
  remember: async (token) => {
    if (token) await writePref(TOKEN_PREF, token);
    else await removePrefs((key) => key === TOKEN_PREF);
  },
  remembered: () => readPref<string>(TOKEN_PREF),
  seenDeviceToken: () => readPref<string>(DEVICE_TOKEN_PREF),
  keepDeviceToken: async (token) => {
    if (token) await writePref(DEVICE_TOKEN_PREF, token);
    else await removePrefs((key) => key === DEVICE_TOKEN_PREF);
  },
  forgetShown: () => (pushNative.available ? pushNative.forgetShown() : Promise.resolve()),
};

export type RegisterOutcome = "registered" | "no-permission" | "unavailable" | "failed";

/** The token this phone registers, and which kind it is. */
type PhoneToken = Pick<PushDevice, "token" | "kind" | "environment">;

/**
 * This phone's token, the one the system just handed over when `deviceToken`
 * is given (so it is not fetched again): an iPhone's APNs token, in lower
 * case (hex has no case, and one spelling keeps a phone one row), with its
 * environment; an Android phone's FCM token exactly as Google gave it, once
 * its notification channel exists. An outcome instead when there is none to
 * register.
 */
async function phoneToken(deps: RegisterDeps, deviceToken?: string): Promise<PhoneToken | RegisterOutcome> {
  if (deps.platform === "ios") {
    // A simulator has no APNs environment, and nothing to push to.
    const environment = await deps.native.apnsEnvironment();
    if (!environment) return "unavailable";
    return { token: (deviceToken ?? (await deps.native.devicePushToken())).toLowerCase(), kind: "apns", environment };
  }
  // The channel the server's pushes name, made before the server can send one: a push naming a
  // channel that does not exist yet would land in expo-notifications' fallback channel instead.
  await deps.native.ensureChannel();
  return { token: deviceToken ?? (await deps.native.devicePushToken()), kind: "fcm" };
}

/**
 * Register this phone for pushes, if it may. Quiet for the person: a phone
 * with no permission or no connection is simply not registered yet, and the
 * next start tries again. A failure is logged for the developer, never shown.
 */
export async function syncPushRegistration(deps: RegisterDeps = defaultDeps, deviceToken?: string): Promise<RegisterOutcome> {
  if (!deps.native.available || (deps.platform !== "ios" && deps.platform !== "android")) return "unavailable";
  if ((await deps.native.permission()) !== "granted") return "no-permission";
  try {
    const phone = await phoneToken(deps, deviceToken);
    if (typeof phone === "string") return phone;
    const language = Platform.OS === "web" ? null : (getLocales()[0]?.languageTag ?? null);
    const sessionId = await deps.sessionId().catch(() => null);
    await deps.register({ ...phone, platform: deps.platform, label: deviceLabel(), language, session_id: sessionId, app_version: deps.appVersion() });
    await deps.remember(phone.token);
    return "registered";
  } catch (error) {
    // An Android build without Firebase (no google-services.json) fails getDevicePushTokenAsync here.
    console.warn("push: this phone could not be registered", error instanceof Error ? error.message : error);
    return "failed";
  }
}

/**
 * Register again whenever the system hands over a device token this phone
 * has not acted on: Apple or Google replaced it, or it is the first. The
 * system hands one over after every fetch too (native.ts onTokenChanged), so
 * the token is kept before registering, and the same one again stops there.
 * The phone registers the token it was handed, without fetching it again.
 * Answers the unsubscribe.
 */
export function watchPushToken(deps: RegisterDeps = defaultDeps): () => void {
  if (!deps.native.available) return () => {};
  return deps.native.onTokenChanged((deviceToken) => {
    void (async () => {
      if ((await deps.seenDeviceToken().catch(() => null)) === deviceToken) return;
      await deps.keepDeviceToken(deviceToken).catch(() => {});
      await syncPushRegistration(deps, deviceToken);
    })();
  });
}

/**
 * Sign-out step "push" (before revoke, while the session works): the server forgets this phone, then the phone forgets
 * the token; and the badge goes to 0 and the account's notifications leave
 * the lock screen, so the next person sees none of them (and a tap on an old
 * one cannot open the last account's notebook). A failure never stops the
 * sign-out.
 */
export async function unregisterPush(deps: RegisterDeps = defaultDeps): Promise<void> {
  await deps.forgetShown().catch(() => {});
  // The next account signed in on this phone registers whatever token it is handed.
  await deps.keepDeviceToken(null).catch(() => {});
  const token = await deps.remembered();
  if (!token) return;
  try {
    await deps.unregister(token);
  } catch {
    // Offline, or the session the server ended (it has forgotten a bound token itself, with that
    // sign-in). An offline sign-out leaves the token until the session is revoked on the server or
    // another account registers it on this phone.
  }
  await deps.remember(null);
}

onSignOut("push", () => unregisterPush());
