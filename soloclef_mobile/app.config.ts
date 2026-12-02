// The app's config is app.json; this adds what cannot be written there:
// Firebase's google-services.json for the Android build, and where the app
// asks for over-the-air updates (the end of this file).
//
// Android phones are pushed straight through Google's FCM by the Soloclef
// server (soloclef_notify/fcm), with no Expo push service in between, and
// Android hands the app an FCM registration token (lib/push/register.ts)
// only when the build carries its Firebase project's google-services.json.
// The file is never committed: it is the EAS file environment variable
// GOOGLE_SERVICES_JSON (the same name in every EAS environment), whose value
// on a build is the path EAS wrote it to. No FCM key is given to EAS or
// Expo: google-services.json only names the project; the server holds the
// key that sends.
//
// One rule, no fallback: an Android build on EAS without the variable stops
// here, naming it, rather than building an app whose phones can never be
// pushed. Anywhere else (jest, `expo start`, an iOS build, an update) the
// variable is not needed and its absence changes nothing. The runtime
// fingerprint leaves the file out (fingerprint.config.js says why), so
// builds and over-the-air updates match with or without it.
import type { ConfigContext, ExpoConfig } from "expo/config";

/** The EAS file environment variable that holds google-services.json. */
export const GOOGLE_SERVICES_VARIABLE = "GOOGLE_SERVICES_JSON";

type Env = Record<string, string | undefined>;

/** The config with Firebase's file named for Android, from the environment the config is read in. */
export function withGoogleServices(config: ExpoConfig, env: Env): ExpoConfig {
  const file = env[GOOGLE_SERVICES_VARIABLE];
  if (!file) {
    // EAS_BUILD is "true" only on an EAS build worker, EAS_BUILD_PLATFORM the platform it builds.
    if (env.EAS_BUILD === "true" && env.EAS_BUILD_PLATFORM === "android") {
      throw new Error(
        `${GOOGLE_SERVICES_VARIABLE} is not set for this build's EAS environment: an Android build needs Firebase's google-services.json to be pushed (app.config.ts).`,
      );
    }
    return config;
  }
  return { ...config, android: { ...config.android, googleServicesFile: file } };
}

// Over-the-air updates come from Soloclef's own server since 1.2.2 (the
// API's internal/appupdates; the owner, 2026-12-01: "Please move all app
// processes off expo"), signed with Soloclef's key: the app refuses an
// update whose signature does not check against certs/certificate.pem
// (RELEASING.md, "Over-the-air updates"). The release lanes write the
// channel into the native config as before; the server needs it.
//
// app.json keeps the config the builds up to 1.2.1 were made with (Expo's
// server, no certificate). EXPO_UPDATES_LINE=1 gives that config back
// whole, with those builds' store version, and so their fingerprint: only
// for publishing to them through `eas update` (scripts/safe-update.mjs
// sets it) until they are replaced. Never set it for a build.

/** The variable that gives back the config of the builds that ask Expo. */
export const EXPO_LINE_VARIABLE = "EXPO_UPDATES_LINE";
/** The store version of the last builds that ask Expo: App Store build 7 and Google Play's, 1.2.1. */
export const EXPO_LINE_VERSION = "1.2.1";
/** Where every build from 1.2.2 on asks for updates, and the certificate it checks them with. */
export const OWN_UPDATES = {
  url: "https://notes.danvics.com/api/v1/app-updates/manifest",
  codeSigningCertificate: "./certs/certificate.pem",
  codeSigningMetadata: { keyid: "main", alg: "rsa-v1_5-sha256" as const },
};

/** The config for the update line the environment names: Soloclef's server, or (EXPO_UPDATES_LINE=1) the old builds' own. */
export function withUpdatesLine(config: ExpoConfig, env: Env): ExpoConfig {
  if (env[EXPO_LINE_VARIABLE] === "1") return { ...config, version: EXPO_LINE_VERSION };
  return { ...config, updates: { ...config.updates, ...OWN_UPDATES } };
}

export default ({ config }: ConfigContext): ExpoConfig =>
  withUpdatesLine(withGoogleServices(config as ExpoConfig, process.env), process.env);
