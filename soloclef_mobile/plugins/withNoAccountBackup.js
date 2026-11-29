// Nothing of the account leaves an Android phone in a backup (plan §5). The
// app keeps an account's data in AsyncStorage (the saved cache with notebooks,
// notes and the last messages of each chat, drafts, the outbox, the upload
// queue), Zero's SQLite copy (files/SQLite), Keep offline's files
// (files/kept) and SecureStore's prefs. Android's Auto Backup takes all of an
// app's data by default (allowBackup defaults to true), up to 25 MB to Google
// Drive, and a device-to-device transfer takes it with no cap; restored on
// another phone it would sit there with no session to go with it.
//
// So, for every Android version:
// - android:allowBackup="false": no cloud backup up to Android 11, and none
//   on 12+ either;
// - android:dataExtractionRules (Android 12+): every domain excluded from
//   both <cloud-backup> and <device-transfer> (allowBackup="false" alone
//   still lets a device-to-device transfer copy an app targeting 12+);
// - android:fullBackupContent (Android 11 and lower, and adb backup): every
//   domain excluded.
// expo-secure-store's own rules (configureAndroidBackup) are turned off in
// app.json: they excluded only its own prefs. iOS is the app's code: AsyncStorage
// is excluded from iCloud by default, the cache folder is never backed up,
// and Keep offline's and Zero's folders are excluded with modules/no-backup.
// tests/backup-config.test.ts reads the generated manifest. docs/limits.md,
// "Cache and offline".
const fs = require("fs");
const path = require("path");
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

const BACKUP_RULES = "soloclef_backup_rules";
const EXTRACTION_RULES = "soloclef_data_extraction_rules";
/** Every storage domain Android's backup rules name: the app's credential-protected and device-protected storage, and its external files. */
const DOMAINS = ["root", "file", "database", "sharedpref", "external", "device_root", "device_file", "device_database", "device_sharedpref"];

const excludes = (indent) => DOMAINS.map((domain) => `${indent}<exclude domain="${domain}" path="." />`).join("\n");

function dataExtractionRulesXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by plugins/withNoAccountBackup.js: nothing of the account in a backup or a device transfer. -->
<data-extraction-rules>
  <cloud-backup>
${excludes("    ")}
  </cloud-backup>
  <device-transfer>
${excludes("    ")}
  </device-transfer>
</data-extraction-rules>
`;
}

function fullBackupContentXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by plugins/withNoAccountBackup.js: nothing of the account in a backup. -->
<full-backup-content>
${excludes("  ")}
</full-backup-content>
`;
}

function setNoBackup(manifest) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  app.$["android:allowBackup"] = "false";
  app.$["android:fullBackupContent"] = `@xml/${BACKUP_RULES}`;
  app.$["android:dataExtractionRules"] = `@xml/${EXTRACTION_RULES}`;
  return manifest;
}

const withNoAccountBackup = (config) => {
  config = withAndroidManifest(config, (c) => {
    c.modResults = setNoBackup(c.modResults);
    return c;
  });
  config = withDangerousMod(config, [
    "android",
    async (c) => {
      const dir = path.join(c.modRequest.platformProjectRoot, "app", "src", "main", "res", "xml");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${BACKUP_RULES}.xml`), fullBackupContentXml());
      fs.writeFileSync(path.join(dir, `${EXTRACTION_RULES}.xml`), dataExtractionRulesXml());
      return c;
    },
  ]);
  return config;
};

module.exports = withNoAccountBackup;
module.exports.DOMAINS = DOMAINS;
module.exports.dataExtractionRulesXml = dataExtractionRulesXml;
module.exports.fullBackupContentXml = fullBackupContentXml;
module.exports.setNoBackup = setNoBackup;
