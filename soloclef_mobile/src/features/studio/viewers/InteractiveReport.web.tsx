// The browser build's stand-in for the WebView (react-native-webview has no
// web implementation): the same document in a sandboxed iframe with an
// opaque origin, as the website shows it; the bridge talks by postMessage.
// Only for the browser tests and screenshots.
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { View } from "react-native";

import type { ArtifactFile } from "../../../lib/studio/manifest";
import { BRIDGE_TO_REPORT, parseBridgeMessage } from "../../../lib/studio/report/bridge";
import { Text } from "../../../ui/Text";
import { gutter } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { useReportDocument } from "./InteractiveReport.shared";

export type ReportFrameHandle = { goto: (index: number) => void };

export { useReportDocument };

export const InteractiveReport = forwardRef<ReportFrameHandle, { artifactId: number; generation: number; file: ArtifactFile; onToc: (items: string[]) => void; onActive: (index: number) => void }>(function InteractiveReport({ artifactId, generation, file, onToc, onActive }, ref) {
  const doc = useReportDocument(artifactId, generation, file);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const handlers = useRef({ onToc, onActive });
  handlers.current = { onToc, onActive };
  const waiting = useDelayedFlag(doc.status === "loading");
  useImperativeHandle(ref, () => ({ goto: (index) => frame.current?.contentWindow?.postMessage({ source: BRIDGE_TO_REPORT, type: "goto", index }, "*") }));
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const message = parseBridgeMessage(event.data);
      if (message?.type === "toc") handlers.current.onToc(message.items);
      else if (message?.type === "active") handlers.current.onActive(message.index);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);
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
  return <iframe ref={frame} title={file.filename} sandbox="allow-scripts" srcDoc={doc.html} style={{ flex: 1, border: 0, width: "100%", height: "100%", background: "#fff" }} data-testid="report-frame" />;
});
