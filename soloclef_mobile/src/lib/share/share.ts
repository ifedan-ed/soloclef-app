// Handing a link out of the app: Copy puts it on the clipboard; Share opens
// the system share sheet (Messages, Mail, AirDrop…), which is a modal and so
// waits until no sheet of ours shows (ui/sheets/sheetQueue.ts). The browser
// build has no share sheet: Share copies instead and says so.
import * as Clipboard from "expo-clipboard";
import { Platform, Share } from "react-native";

import { sheets } from "../../ui/sheets/sheetQueue";

export async function copyText(text: string): Promise<boolean> {
  try {
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
}

/** Opens the share sheet with a link (and a line of text around it). Resolves "shared", "copied" (no share sheet here) or "failed". */
export function shareLink(url: string, message?: string): Promise<"shared" | "copied" | "failed"> {
  return new Promise((resolve) => {
    sheets.whenClear(async () => {
      if (Platform.OS === "web") {
        resolve((await copyText(url)) ? "copied" : "failed");
        return;
      }
      try {
        await Share.share(Platform.OS === "ios" ? { url, message } : { message: message ? `${message}\n${url}` : url });
        resolve("shared");
      } catch {
        resolve("failed");
      }
    });
  });
}
