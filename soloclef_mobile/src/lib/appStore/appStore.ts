// Soloclef's App Store listing: its page, where an update is installed from.
// It opens when a person taps "Soloclef 1.2.0 is out", the push the server
// sends an iPhone on an older version (lib/push/deepLinks.ts, kind
// "update"), or the same line in the Inbox (features/inbox/targets.ts). The
// address is the app's own, never one a push carries, so no push can make the
// app open an address the server chose. Opened with Linking, which on an
// iPhone hands an apps.apple.com address to the App Store app itself.
// Android has no Play listing (only an internal preview build) and the
// browser build no store, so the server tells only iPhones.
import { Linking } from "react-native";

import { sheets } from "../../ui/sheets/sheetQueue";

/** The app's App Store id (soloclef-store/SUBMIT.md, App Store Connect). */
export const APP_STORE_ID = "6821393434";

export const APP_STORE_PAGE_URL = `https://apps.apple.com/app/id${APP_STORE_ID}`;

/**
 * Open the listing once no sheet is showing (the one-modal rule: the App
 * Store opening over a sheet still sliding away can be torn down with it).
 * A refusal is dropped: Linking only refuses an address no app takes, and
 * every iPhone has the App Store.
 */
export function openAppStore(): void {
  sheets.whenClear(() => void Linking.openURL(APP_STORE_PAGE_URL).catch(() => {}));
}
