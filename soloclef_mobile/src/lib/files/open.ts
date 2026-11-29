// Handing something to the rest of the phone: a file to another app or the
// share sheet (another app that opens it, Save to Files, AirDrop), a link to the share
// sheet, text to the clipboard. The phone's own sheets open only once no
// sheet of the app's shows (sheets.whenClear, the one-modal rule).
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { Platform, Share } from "react-native";

import { sheets } from "../../ui/sheets/sheetQueue";

const UTIS: Record<string, string> = {
  "application/pdf": "com.adobe.pdf",
  "image/png": "public.png",
  "image/jpeg": "public.jpeg",
  "image/svg+xml": "public.svg-image",
  "audio/mpeg": "public.mp3",
  "audio/mp4": "public.mpeg-4-audio",
  "video/mp4": "public.mpeg-4",
  "text/markdown": "net.daringfireball.markdown",
  "text/html": "public.html",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "org.openxmlformats.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "org.openxmlformats.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "org.openxmlformats.spreadsheetml.sheet",
};

/** A local file to the share sheet, where the phone's own apps open, keep or send it. */
export function shareFileAt(uri: string, { mime, name }: { mime?: string; name?: string } = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    sheets.whenClear(() => {
      Sharing.isAvailableAsync()
        .then((ok) => {
          if (!ok) throw new Error("Sharing is not available on this device.");
          return Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: name, UTI: mime ? UTIS[mime] : undefined });
        })
        .then(resolve, reject);
    });
  });
}

/** A link (a public link) to the share sheet. */
export function shareLink(url: string, title?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    sheets.whenClear(() => {
      Share.share(Platform.OS === "ios" ? { url, title } : { message: url, title }, { dialogTitle: title }).then(() => resolve(), reject);
    });
  });
}

export async function copyText(text: string): Promise<boolean> {
  try {
    return await Clipboard.setStringAsync(text);
  } catch {
    return false;
  }
}
