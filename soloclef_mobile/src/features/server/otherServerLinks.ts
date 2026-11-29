// Links the phone hands to the app as universal links (app.json: iOS
// associatedDomains, Android intentFilters) are notes.danvics.com's only:
// they are native config, fixed in the build. Links from any other Soloclef
// server (an invitation, a public notebook) are not universal links, so they
// open in the browser, on that server's website, as they would without the app.
//
// The reverse needs a hand here: with another server chosen, a
// notes.danvics.com link must not open its invitation or public page against
// the chosen server (whose codes and links are its own). src/app/+native-intent.tsx
// sends such a link here instead of to its route, and it opens in the in-app
// browser once the app is drawn. With notes.danvics.com chosen (the default),
// every link goes to its route exactly as before.
import * as WebBrowser from "expo-web-browser";
import { useEffect } from "react";

import { serverHost } from "../../lib/api/server";
import { sheets } from "../../ui/sheets/sheetQueue";

/** The hosts whose links open in the app: app.json's, which tests/server-choice.test.ts holds to this. */
export const UNIVERSAL_LINK_HOSTS = ["notes.danvics.com"] as const;

/** `url` itself, to open in the browser, when it is a universal link of a server other than `current`; null otherwise. */
export function linkForAnotherServer(url: string, current: string): string | null {
  const m = /^https:\/\/([^/?#:]+)(?::\d+)?(?:[/?#]|$)/i.exec(url.trim());
  if (!m) return null;
  const host = m[1].toLowerCase();
  if (!(UNIVERSAL_LINK_HOSTS as readonly string[]).includes(host)) return null;
  return host === serverHost(current).toLowerCase() ? null : url.trim();
}

const held: string[] = [];
const listeners = new Set<() => void>();

/** Keeps a link to open in the browser as soon as the app is drawn. */
export function holdForBrowser(url: string): void {
  held.push(url);
  listeners.forEach((fn) => fn());
}

/** Opens the held links in the in-app browser, one at a time, once `ready` (the root is drawn). */
export function useOtherServerLinks(ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    const open = () => {
      while (held.length) {
        const url = held.shift() as string;
        sheets.whenClear(() => void WebBrowser.openBrowserAsync(url).catch(() => {}));
      }
    };
    open();
    listeners.add(open);
    return () => {
      listeners.delete(open);
    };
  }, [ready]);
}
