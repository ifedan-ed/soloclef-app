// A whole folder, its structure kept (plan §2.2 "Drag and drop a folder"):
// Directory.pickDirectoryAsync (expo-file-system 57: the Files app on iOS,
// Android's Storage Access Framework), then every file under it
// (lib/files/folderWalk.ts). The upload queue sends them one request at a
// time to /documents/folder-upload (lib/uploads/uploadQueue.ts). The picker
// opens only once no sheet shows (the one-modal rule).
//
// iOS is checked in spike S7; the fallback is picking many files. In the
// browser build (pickFolder.web.ts) there is no folder picker.
import { Directory, File } from "expo-file-system";

import { sheets } from "../../ui/sheets/sheetQueue";
import { type Entry, type PickedFolder, walkFolder } from "./folderWalk";

function entryOf(item: File | Directory): Entry {
  if (item instanceof Directory) return { kind: "dir", name: item.name, list: () => item.list().map(entryOf) };
  return { kind: "file", name: item.name, size: item.size ?? 0, uri: item.uri, mimeType: item.type };
}

/** Opens the folder picker once no sheet shows; null when cancelled. */
export function pickFolder(): Promise<PickedFolder | null> {
  return new Promise((resolve, reject) => {
    sheets.whenClear(() => {
      Directory.pickDirectoryAsync()
        .then((dir) => walkFolder({ name: dir.name, list: () => dir.list().map(entryOf) }))
        .then(resolve)
        .catch((error: unknown) => {
          // Cancelled: the picker throws instead of answering.
          if (/cancel/i.test(String((error as Error)?.message ?? ""))) resolve(null);
          else reject(error);
        });
    });
  });
}

export const FOLDER_PICKER_AVAILABLE = true;
