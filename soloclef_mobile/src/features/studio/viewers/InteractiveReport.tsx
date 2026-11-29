// An interactive (HTML) report in the one WebView of the app (plan §3.5,
// decision 7): the HTML is fetched with this phone's session and passed in
// as a string with no base URL, so the page has no origin, no cookies, no
// token and no file access; its policy refuses every network request except
// the signed media links the viewer wrote into its players; it never
// navigates: every request goes through decideReportNavigation
// (lib/studio/report/navigation.ts), which loads only the report's own
// document, opens a tapped http(s) link in the in-app browser sheet, asks on
// a sheet before any other http(s) link, and refuses every other scheme
// (soloclef:// included). The contents bridge
// (lib/studio/report/bridge.ts) sends the headings and the one being read,
// and takes "go to section n". The browser build draws an iframe instead
// (InteractiveReport.web.tsx).
import * as WebBrowser from "expo-web-browser";
import { forwardRef, useImperativeHandle, useRef } from "react";
import { View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import type { ArtifactFile } from "../../../lib/studio/manifest";
import { gotoScript, parseBridgeMessage } from "../../../lib/studio/report/bridge";
import { decideReportNavigation, linkHost, REPORT_ORIGIN_WHITELIST, ReportLinkGate } from "../../../lib/studio/report/navigation";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { openSheet } from "../../sheets/catalog";
import { Text } from "../../../ui/Text";
import { gutter } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { NO_DATA_DETECTORS } from "../../../ui/webViewProps";
import { useReportDocument } from "./InteractiveReport.shared";

export type ReportFrameHandle = { goto: (index: number) => void };

export const InteractiveReport = forwardRef<ReportFrameHandle, { artifactId: number; generation: number; file: ArtifactFile; onToc: (items: string[]) => void; onActive: (index: number) => void }>(function InteractiveReport({ artifactId, generation, file, onToc, onActive }, ref) {
  const doc = useReportDocument(artifactId, generation, file);
  const web = useRef<WebView>(null);
  const handlers = useRef({ onToc, onActive });
  handlers.current = { onToc, onActive };
  // One gate per report shown: at most one ask, none after a Cancel.
  const gate = useRef<ReportLinkGate | null>(null);
  gate.current ??= new ReportLinkGate();
  const waiting = useDelayedFlag(doc.status === "loading");
  useImperativeHandle(ref, () => ({ goto: (index) => web.current?.injectJavaScript(gotoScript(index)) }));
  if (doc.status === "error") {
    return (
      <Text tone="danger" style={{ padding: gutter }} testID="report-frame-error">
        {doc.message}
      </Text>
    );
  }
  if (doc.status === "loading") {
    return waiting ? (
      <Text tone="muted" style={{ padding: gutter }} testID="report-frame-loading">
        Loading report…
      </Text>
    ) : (
      <View />
    );
  }
  return (
    <WebView
      ref={web}
      source={{ html: doc.html }}
      // Every origin, so every request reaches onShouldStartLoadWithRequest below: a URL that fails the
      // whitelist would be handed to Linking.openURL by react-native-webview itself, unasked.
      originWhitelist={REPORT_ORIGIN_WHITELIST as string[]}
      javaScriptEnabled
      domStorageEnabled={false}
      incognito
      sharedCookiesEnabled={false}
      thirdPartyCookiesEnabled={false}
      allowFileAccess={false}
      allowFileAccessFromFileURLs={false}
      allowUniversalAccessFromFileURLs={false}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      allowsBackForwardNavigationGestures={false}
      setSupportMultipleWindows={false}
      dataDetectorTypes={NO_DATA_DETECTORS}
      textZoom={100}
      onMessage={(e: WebViewMessageEvent) => {
        const message = parseBridgeMessage(e.nativeEvent.data);
        if (message?.type === "toc") handlers.current.onToc(message.items);
        else if (message?.type === "active") handlers.current.onActive(message.index);
      }}
      // The report may not go anywhere itself (lib/studio/report/navigation.ts).
      onShouldStartLoadWithRequest={(request) => handleReportNavigation(request, gate.current!)}
      style={{ flex: 1, backgroundColor: "#ffffff" }}
      testID="report-frame"
    />
  );
});

/** Open a web link in the in-app browser sheet, once no sheet shows. */
function openInBrowser(url: string): void {
  sheets.whenClear(() => void WebBrowser.openBrowserAsync(url).catch(() => {}));
}

/** The WebView's onShouldStartLoadWithRequest: true only for the report's own document. */
export function handleReportNavigation(request: { url: string; isTopFrame?: boolean; navigationType?: string }, gate: ReportLinkGate): boolean {
  const decision = decideReportNavigation(request);
  if (decision.action === "load") return true;
  if (decision.action === "open") openInBrowser(decision.url);
  else if (decision.action === "ask" && gate.begin()) {
    const url = decision.url;
    openSheet("confirm", {
      title: `Open ${linkHost(url)}?`,
      message: url,
      confirmLabel: "Open link",
      testID: "report-link",
      onConfirm: () => {
        gate.end(true);
        openInBrowser(url);
      },
      onCancel: () => gate.end(false),
    });
  }
  return false;
}
