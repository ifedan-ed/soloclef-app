// Earlier builds synced through Rocicorp Zero, which kept a copy of the
// account's documents and chats in SQLite on the phone (expo-sqlite's own
// folder: Documents/SQLite on iOS, files/SQLite on Android; Zero was the
// only user of expo-sqlite in the app). The app no longer reads it, and a
// sign-out no longer knows to drop it, so it is deleted here: once per start
// (a phone updated while signed in) and at every sign-out (step "cache").
// Remove this file once no installed build can have used Zero.
//
// expo-sqlite stays in package.json: it is native code compiled into the
// current build, and removing it changes the native fingerprint.
import { Platform } from "react-native";

import { onSignOut } from "../../features/auth/signOutSteps";
import { fs } from "../files/fs";

let done = false;

/** Deletes expo-sqlite's folder (Zero's old copy) if it is there. Nothing in the browser build (Zero kept its copy in IndexedDB there, and the browser build is the tests'). */
export function dropZeroLeftovers(): void {
  if (done || Platform.OS === "web") return;
  const system = fs();
  if (!system) return;
  // Required here, not imported: only a phone has it, and only this one value is wanted.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const directory = (require("expo-sqlite") as { defaultDatabaseDirectory?: string }).defaultDatabaseDirectory;
  done = true;
  if (!directory) return;
  const folder = `${directory.startsWith("file://") ? directory : `file://${directory}`}`.replace(/\/?$/, "/");
  if (system.exists(folder)) system.delete(folder);
}

onSignOut("cache", () => {
  done = false;
  dropZeroLeftovers();
});
