// expo-notifications, behind one small interface so the rest of lib/push
// (and its tests) never import the module directly. The browser build gets
// native.web.ts, where nothing is available.
//
// Each phone is pushed straight through its platform's own service, with no
// third party in between: an iPhone through Apple (the server's
// soloclef_notify/apns), so it registers its own APNs device token and the
// APNs environment its build was signed for; an Android phone through
// Google's FCM (soloclef_notify/fcm), so it registers its FCM registration
// token. Both come from getDevicePushTokenAsync. A push reaches the app the
// same way from either: the server puts kind, path, v and server under the
// payload's "body" key (an APNs payload key; on Android a data-only FCM
// message's "body", which expo-notifications presents and parses), and
// expo-notifications hands it to the app as content.data on both, so
// onTapped, lastTap and the foreground handler read one shape (deepLinks.ts).
//
// expo-application is expo-notifications' own dependency (it reads the APNs
// environment the same way for Expo's token), so its native module is in
// every build already: reading it here needs no new native code.
import * as Application from "expo-application";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { APP_NAME } from "../appName/appName";

export type PermissionState = "granted" | "denied" | "undetermined";

/** The APNs environment a build's tokens are minted in: App Store and TestFlight builds "production", development builds "sandbox". */
export type ApnsEnvironment = "production" | "sandbox";

export type PushTap = { identifier: string; data: unknown };

export type PushNative = {
  /** False in the browser build: no token, no permission, no badge. */
  available: boolean;
  permission(): Promise<PermissionState>;
  requestPermission(): Promise<PermissionState>;
  /**
   * This phone's own device token, as the system gives it: an iPhone's APNs token (hex) or an
   * Android phone's FCM registration token (whose case matters, so it is never changed here).
   */
  devicePushToken(): Promise<string>;
  /** The APNs environment this build was signed for; null where there is none (a simulator). */
  apnsEnvironment(): Promise<ApnsEnvironment | null>;
  /**
   * The phone's device token whenever the system hands one over: when it changes, and also after
   * every fetch (devicePushToken), so a listener must ignore a token it has seen.
   */
  onTokenChanged(fn: (deviceToken: string) => void): () => void;
  setBadge(count: number): Promise<void>;
  /** The Android channel every push lands in (the server's channelId, soloclef_notify/delivery androidChannel). */
  ensureChannel(): Promise<void>;
  /**
   * In the foreground, no banner and no sound: the app shows a toast instead.
   * A push `accept` turns down (another server's: deepLinks.ts pushIsFrom) is
   * not listed and sets no badge either.
   */
  handleInForeground(accept?: (data: unknown) => boolean): void;
  onReceived(fn: (title: string | null, data: unknown) => void): () => void;
  onTapped(fn: (tap: PushTap) => void): () => void;
  /** The push the app was opened from, if any (a cold start). */
  lastTap(): Promise<PushTap | null>;
  /** Forget that push once it has been followed, so a later sign-in or remount never opens it again. */
  clearLastTap(): Promise<void>;
  /** At sign-out: the icon's badge to 0 and this account's notifications off the lock screen and the list. */
  forgetShown(): Promise<void>;
  /** Device tests only (app/e2e-push.tsx): a local notification shaped as the server's push, shown in `seconds`. */
  scheduleLocal(push: { title: string; body: string; data: Record<string, unknown> }, seconds: number): Promise<void>;
};

export const ANDROID_CHANNEL = "soloclef";

function state(status: Notifications.NotificationPermissionsStatus): PermissionState {
  if (status.granted || status.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return "granted";
  return status.canAskAgain && status.status !== "denied" ? "undetermined" : "denied";
}

export const pushNative: PushNative = {
  available: Platform.OS !== "web",
  permission: async () => state(await Notifications.getPermissionsAsync()),
  requestPermission: async () => state(await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: true, allowSound: true } })),
  devicePushToken: async () => String((await Notifications.getDevicePushTokenAsync()).data),
  apnsEnvironment: async () => {
    // The entitlement's own words: "development" is Apple's sandbox host.
    const entitlement = await Application.getIosPushNotificationServiceEnvironmentAsync();
    return entitlement === "production" ? "production" : entitlement === "development" ? "sandbox" : null;
  },
  onTokenChanged: (fn) => {
    const sub = Notifications.addPushTokenListener((t) => {
      // As the system gives it: an FCM token's case matters, and an APNs token is lower-case hex already.
      if (typeof t.data === "string") fn(t.data);
    });
    return () => sub.remove();
  },
  setBadge: async (count) => {
    await Notifications.setBadgeCountAsync(count);
  },
  ensureChannel: async () => {
    if (Platform.OS !== "android") return;
    // HIGH: shown as a heads-up banner, as an iPhone shows a push. A push here is something the person
    // started and is waiting on (a finished output, a draft to confirm), not chatter. Android lets the
    // person lower it per channel, and keeps a channel's importance once made.
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, { name: APP_NAME, importance: Notifications.AndroidImportance.HIGH });
  },
  handleInForeground: (accept = () => true) => {
    Notifications.setNotificationHandler({
      handleNotification: async (n) => {
        const ours = accept(n.request.content.data);
        return { shouldShowBanner: false, shouldShowList: ours, shouldPlaySound: false, shouldSetBadge: ours };
      },
    });
  },
  onReceived: (fn) => {
    const sub = Notifications.addNotificationReceivedListener((n) => fn(n.request.content.title, n.request.content.data));
    return () => sub.remove();
  },
  onTapped: (fn) => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => fn({ identifier: r.notification.request.identifier, data: r.notification.request.content.data }));
    return () => sub.remove();
  },
  lastTap: async () => {
    const r = await Notifications.getLastNotificationResponseAsync();
    return r ? { identifier: r.notification.request.identifier, data: r.notification.request.content.data } : null;
  },
  clearLastTap: () => Notifications.clearLastNotificationResponseAsync(),
  forgetShown: async () => {
    await Promise.allSettled([Notifications.setBadgeCountAsync(0), Notifications.dismissAllNotificationsAsync(), Notifications.clearLastNotificationResponseAsync()]);
  },
  scheduleLocal: async (push, seconds) => {
    await Notifications.scheduleNotificationAsync({
      content: { title: push.title, body: push.body, data: push.data },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: ANDROID_CHANNEL },
    });
  },
};
