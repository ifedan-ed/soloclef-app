// What calls for a new native build (the runtime version over-the-air updates
// are matched on): everything Expo counts by default, less package.json's
// scripts, .gitignore and eas.json. None of them changes what the installed
// app's native layer can run (eas.json holds build profiles and settings; this
// app's config reads none of it), so changing one no longer strands installed
// phones on an old runtime.
//
// Also left out: Firebase's google-services.json (app.config.ts), which an
// EAS build reads from the file variable GOOGLE_SERVICES_JSON, written to
// eas-environment-secrets/<hash> outside the project. Expo counts that file's
// contents in the Android fingerprint, but the machine that starts a build or
// publishes an update has no copy, so the fingerprint it computes would never
// match the build's: EAS stops the build ("Runtime version mismatch", seen on
// the first build with it, 2026-11-24), and updates would never reach Android
// phones. The file only names the Firebase project for the native Firebase
// library; no JavaScript reads it, so an update made without it runs on a
// build made with it. A changed google-services.json still needs a new build
// to reach phones.
//
// And left out of the app config Expo hashes: the photo, video and audio
// read permissions in android.blockedPermissions (MEDIA_PERMISSIONS below).
// Google Play refuses an app that holds READ_MEDIA_IMAGES or READ_MEDIA_VIDEO
// when the system Photo Picker does the job, so the Android build blocks them
// (expo-screen-capture brought READ_MEDIA_IMAGES in, for a screenshot listener
// the app does not use), and Photos on Android opens the Photo Picker without
// asking for anything (src/lib/files/pickFiles.ts). Expo hashes the whole app
// config for both platforms, so without this the entries would change the
// iPhone's fingerprint too and strand iPhones on build 5 (1.2.0), though iOS
// never reads android.*. They do not change what JavaScript can run on
// Android either: no JavaScript asks for them, and the Photo Picker works on
// a build that holds them as on one that does not. Any other permission
// added to the list still changes both fingerprints, as before.
//
// And the app's version (app.json "version"), counted as FINGERPRINT_VERSION
// whatever the stores show. A store version that is out cannot take new
// builds, so a new iPhone build needs a new version (1.2.0 was out when the
// text-selection build was made, 2026-11-27); the version is only the number
// the stores show, and nothing an update's JavaScript runs depends on it.
// Counted as written, it would change Android's runtime too and leave the
// Android phones (built as 1.2.0, runtime 4b2bc239) without updates until a
// new Android build, though their native layer is the same. Counting the
// version the existing builds were made with keeps their runtimes; what
// decides an update's reach is the native layer itself, as everywhere else
// in the fingerprint. Never change FINGERPRINT_VERSION: that alone would
// strand every installed build.
//
// And Android's own name and pictures (ANDROID_ONLY_ENTRIES and
// plugins/withAndroidName.js; 2026-12-25): on Android the app is called
// Quillcite, with its own icon and splash, and the iPhone app stays Soloclef.
// Expo hashes the whole app config and every config plugin for both
// platforms, so the entries that say it would change the iPhone's runtime
// too, though prebuild for the iPhone reads none of them. They are left out
// for both. Android's runtime still changes with the pictures: Expo hashes
// the image files those entries name (the icon and the splash) for Android
// alone, by their contents. The launcher's name by itself changes no
// runtime: no JavaScript depends on it.
const { SourceSkips } = require('expo/fingerprint');

/** The blocked permissions the fingerprint leaves out (see above). */
const MEDIA_PERMISSIONS = [
  'READ_MEDIA_IMAGES',
  'READ_MEDIA_VIDEO',
  'READ_MEDIA_AUDIO',
  'READ_MEDIA_VISUAL_USER_SELECTED',
];

// The config is hashed as one sorted JSON string; each entry follows another
// in the list (it never comes first), so it is matched with its leading comma.
const MEDIA_ENTRY = new RegExp(`,"android\\.permission\\.(?:${MEDIA_PERMISSIONS.join('|')})"`, 'g');

/** The version the fingerprint counts (see above). */
const FINGERPRINT_VERSION = '1.2.0';
// The app's version in the hashed config: the one "version" key it holds.
const VERSION_ENTRY = /"version":"[^"]*"/;

// Android's own entries (see above), as they stand in the hashed string: its
// keys and lists are sorted, so the plugin comes first in its list, "android"
// first in the splash screen's settings, and "icon" follows another key of
// "android". Only the iPhone's and the browser's icon is called icon.png.
const ANDROID_ONLY_ENTRIES = [
  /"\.\/plugins\/withAndroidName",/,
  /"android":\{"dark":\{"image":"[^"]*"\},"image":"[^"]*"\},/,
  /,"icon":"\.\/assets\/images\/icon\.android\.png"/,
];

/**
 * Expo's fileHookTransform: the app config's contents without the
 * MEDIA_PERMISSIONS entries and Android's own, and with FINGERPRINT_VERSION
 * for the version; files go through untouched.
 * @type {import('expo/fingerprint').FileHookTransformFunction}
 */
function fileHookTransform(source, chunk) {
  if (source.type !== 'contents' || source.id !== 'expoConfig' || typeof chunk !== 'string') return chunk;
  const shared = ANDROID_ONLY_ENTRIES.reduce((text, entry) => text.replace(entry, ''), chunk);
  return shared.replace(MEDIA_ENTRY, '').replace(VERSION_ENTRY, `"version":"${FINGERPRINT_VERSION}"`);
}

/** @type {import('expo/fingerprint').Config} */
module.exports = {
  sourceSkips: SourceSkips.PackageJsonScriptsAll | SourceSkips.GitIgnore,
  ignorePaths: ['eas.json', '**/eas-environment-secrets/**', 'plugins/withAndroidName.js'],
  fileHookTransform,
};
