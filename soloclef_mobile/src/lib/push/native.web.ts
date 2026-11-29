// The browser build (tests and screenshots): no push. Every call says so.
import type { PushNative } from "./native";

export type { ApnsEnvironment, PermissionState, PushNative, PushTap } from "./native";

export const ANDROID_CHANNEL = "soloclef";

export const pushNative: PushNative = {
  available: false,
  permission: async () => "denied",
  requestPermission: async () => "denied",
  devicePushToken: async () => {
    throw new Error("Push notifications are not available in a browser.");
  },
  apnsEnvironment: async () => null,
  onTokenChanged: () => () => {},
  setBadge: async () => {},
  ensureChannel: async () => {},
  handleInForeground: () => {},
  onReceived: () => () => {},
  onTapped: () => () => {},
  lastTap: async () => null,
  clearLastTap: async () => {},
  forgetShown: async () => {},
  scheduleLocal: async () => {},
};
