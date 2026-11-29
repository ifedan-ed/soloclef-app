// The browser build has no folder picker (expo-file-system's
// pickDirectoryAsync is native only): Folder offers "Pick many files"
// instead, as the phone does when spike S7 finds the picker wanting.
import type { PickedFolder } from "./folderWalk";

export function pickFolder(): Promise<PickedFolder | null> {
  return Promise.reject(new Error("No folder picker in the browser build"));
}

export const FOLDER_PICKER_AVAILABLE = false;
