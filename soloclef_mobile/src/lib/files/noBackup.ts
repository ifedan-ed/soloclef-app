// Leaving a folder out of the phone's backups (plan §5): nothing of the
// account may come back on another phone from a backup. iOS: the app's own
// module (modules/no-backup) sets NSURLIsExcludedFromBackupKey on the folder,
// which covers everything in it; it must exist first. Android: nothing to do
// per folder: the app takes no backup at all (allowBackup="false" and
// rules excluding every domain, plugins/withNoAccountBackup.js). The browser
// build: nothing. What is and isn't backed up: docs/limits.md, "Cache and offline".
import { requireOptionalNativeModule } from "expo-modules-core";

// Absent on Android and the web (the module is iOS only), and in jest.
const NoBackup = requireOptionalNativeModule<{ exclude(uri: string): boolean }>("NoBackup");

/** Leave the folder at this file:// address (and what is in it) out of iCloud and computer backups. False when it couldn't. */
export function excludeFromBackup(uri: string): boolean {
  try {
    return NoBackup?.exclude(uri) ?? false;
  } catch {
    // Kept, only not excluded.
    return false;
  }
}
