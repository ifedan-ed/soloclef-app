// The app's config is app.json; this adds the one thing that cannot be
// written there: Firebase's google-services.json for the Android build.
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

export default ({ config }: ConfigContext): ExpoConfig => withGoogleServices(config as ExpoConfig, process.env);
