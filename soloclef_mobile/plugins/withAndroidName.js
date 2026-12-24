// The app's name on Android: the launcher, the system's settings and its
// dialogs show Quillcite (Google Play's listing, since store version 1.2.4).
// app.json's "name" stays Soloclef, the iPhone app's name: Expo has one name
// for both platforms, and prebuild does not tell the config which one it is
// making, so Android's is written into its own native project here
// (res/values/strings.xml, app_name). It must match src/lib/appName/appName.ts.
//
// Prebuild writes app.json's name into app_name first and runs the app's own
// plugins after it, so this one has the last word
// (tests/android-name.test.ts runs both and reads the result).
//
// Neither this file nor its line in app.json counts in the runtime version
// (fingerprint.config.js, "Android's own name and pictures").
const { AndroidConfig, withStringsXml } = require("expo/config-plugins");

const ANDROID_NAME = "Quillcite";

function setAndroidName(strings) {
  return AndroidConfig.Strings.setStringItem([{ $: { name: "app_name" }, _: ANDROID_NAME }], strings);
}

const withAndroidName = (config) =>
  withStringsXml(config, (c) => {
    c.modResults = setAndroidName(c.modResults);
    return c;
  });

module.exports = withAndroidName;
module.exports.ANDROID_NAME = ANDROID_NAME;
