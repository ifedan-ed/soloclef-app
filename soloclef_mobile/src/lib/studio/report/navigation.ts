// What the interactive report's WebView does with a navigation (plan §3.5,
// decision 7). The report is model-written HTML that a prompt-injected source
// can steer, so it never decides where the phone goes:
//
// - The WebView's originWhitelist is every origin ("*"): react-native-webview
//   hands any URL that fails the whitelist straight to Linking.openURL itself,
//   without asking the app (WebViewShared.tsx createOnShouldStartLoadWithRequest),
//   so the whitelist must pass everything for this rule to see it.
// - The page's own document (about:blank, about:srcdoc) loads; nothing else
//   loads inside the WebView, in the top frame or in a frame.
// - An http(s) link the person tapped (iOS reports navigationType "click")
//   opens in the in-app browser sheet, once no sheet shows.
// - Any other http(s) navigation (a script's location.href, window.open, or any
//   link on Android, which reports no gesture: navigationType is always
//   "other") asks first on a sheet; the person's tap on Open is the gesture.
//   One ask at a time; after Cancel the report asks no more until it is
//   opened again, so a script can't keep asking (docs/limits.md, "Studio").
// - Every other scheme (soloclef://, intent:, tel:, data:, javascript:, …) is
//   refused without a word.
//
// The browser build's iframe has sandbox="allow-scripts" (the web's
// html-file-viewer.tsx), which can't navigate the top page or open popups.

/** The fields of react-native-webview's ShouldStartLoadRequest this rule reads. */
export type ReportNavigation = { url: string; isTopFrame?: boolean; navigationType?: string };

export type ReportNavigationDecision = { action: "load" } | { action: "refuse" } | { action: "open"; url: string } | { action: "ask"; url: string };

/** The WebView's origin whitelist: every URL reaches decideReportNavigation (see above). */
export const REPORT_ORIGIN_WHITELIST: readonly string[] = ["*"];

const OWN_DOCUMENT = /^about:(blank|srcdoc)([?#].*)?$/i;
const WEB_LINK = /^https?:\/\/[^\s]+$/i;

/** Whether a URL is a page's own document, loaded from a string (about:blank, about:srcdoc): the report's, or a chat figure's (lib/chat/figures.ts). */
export function isOwnDocument(url: string): boolean {
  return OWN_DOCUMENT.test(url.trim());
}

export function decideReportNavigation(request: ReportNavigation): ReportNavigationDecision {
  const url = (request.url ?? "").trim();
  if (isOwnDocument(url)) return { action: "load" };
  // A frame inside the report (iOS reports them) goes nowhere, and opens nothing.
  if (request.isTopFrame === false) return { action: "refuse" };
  if (!WEB_LINK.test(url)) return { action: "refuse" };
  if (request.navigationType === "click") return { action: "open", url };
  return { action: "ask", url };
}

/**
 * One report's asks: at most one on screen, and none after the person said
 * Cancel once (until the report is opened again: a new gate).
 */
export class ReportLinkGate {
  private asking = false;
  private declined = false;

  /** Whether a new ask may show now; true marks one as showing. */
  begin(): boolean {
    if (this.asking || this.declined) return false;
    this.asking = true;
    return true;
  }

  /** The ask is answered: Open (true) or Cancel / dismissed (false). */
  end(opened: boolean): void {
    this.asking = false;
    if (!opened) this.declined = true;
  }
}

/** The host a link goes to, for the ask ("Open phish.example?"). */
export function linkHost(url: string): string {
  const match = /^https?:\/\/([^/?#]+)/i.exec(url);
  return match ? match[1].replace(/^[^@]*@/, "").toLowerCase() : url;
}
