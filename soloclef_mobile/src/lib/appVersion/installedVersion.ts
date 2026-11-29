// The version of the app installed on this phone ("1.1.0"): what More shows
// under its rows and what the push registration tells the server
// (lib/push/register.ts), which compares it with the App Store's and pushes
// "Soloclef 1.2.0 is out" to a phone on an older one. One source for both,
// so they never disagree.
//
// The source is the app config the running bundle carries
// (`Constants.expoConfig.version`, app.json's `expo.version`), and it is the
// installed build's own: the runtime version is the native fingerprint
// (app.json `runtimeVersion.policy: "fingerprint"`), and fingerprint.config.js
// does not skip `SourceSkips.ExpoConfigVersions`, so the version is part of
// the fingerprint. An over-the-air update therefore reaches only builds of the
// same version, and the config an update brings says the version the build
// already has.
//
// Not expo-application's `nativeApplicationVersion`: its native module is in
// every build in the field (expo-notifications depends on it, lib/push/native.ts),
// so it would not crash, but it is null in the browser build, and a second
// source is a second answer that could one day differ from what More shows.
import Constants from "expo-constants";

/** The installed version, or null when the build's config carries none (then nothing that needs it guesses one). */
export function installedVersion(): string | null {
  const version = Constants.expoConfig?.version;
  return typeof version === "string" && version.trim() ? version.trim() : null;
}
