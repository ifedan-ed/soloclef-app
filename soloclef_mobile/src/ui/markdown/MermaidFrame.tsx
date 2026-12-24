// One Mermaid diagram drawn on the phone: Mermaid itself, run in a WebView of
// its own on a page the app writes (lib/render/mermaid/mermaid.ts,
// mermaidPage), because Mermaid needs a browser's DOM to lay a diagram out.
// The WebView is locked down as the chat's figures are
// (features/chat/tools/FigureFrame.tsx), but runs JavaScript, Mermaid's and
// the page's only: the page's policy lets it load nothing, from anywhere; no
// storage, cookies or files; it loads only its own page (isFigureDocument).
// It tells the app what it drew (size and kind) or that it could not.
//
// In the answer or note (`maxZoom` 1) it takes no touches: a swipe over it
// scrolls, and a tap goes to the block's Full screen. Full screen
// (`maxZoom` above 1) can be pinched. The browser build draws in its own page
// instead (MermaidFrame.web.tsx). Memoised on its source and theme: a list
// that re-renders keeps the same page, so the WebView never draws it again.
import { memo, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { isFigureDocument } from "../../lib/chat/figures";
import { type Drawn, mermaidPage, type MermaidTheme, readPageMessage } from "../../lib/render/mermaid/mermaid";
import { mermaidScript } from "../../lib/render/mermaid/mermaidScript";
import { NO_DATA_DETECTORS } from "../webViewProps";

// Every URL reaches isFigureDocument: react-native-webview hands one that fails
// its whitelist to Linking.openURL by itself (lib/studio/report/navigation.ts).
const EVERY_ORIGIN = ["*"];

export type MermaidFrameProps = {
  source: string;
  theme: MermaidTheme;
  /** 1: fixed, fills the width, takes no touches. Above 1: pinch to zoom up to it (Full screen). */
  maxZoom?: number;
  onDrawn: (drawn: Drawn) => void;
  onFailed: () => void;
  /** The native view stopped. Its source may still draw in a new view. */
  onInterrupted?: () => void;
};

export const MermaidFrame = memo(function MermaidFrame({ source, theme, maxZoom = 1, onDrawn, onFailed, onInterrupted }: MermaidFrameProps) {
  const page = useMemo(() => ({ html: mermaidPage({ script: mermaidScript(), source, theme, maxZoom }) }), [source, theme, maxZoom]);
  const zoom = maxZoom > 1;
  const said = (event: WebViewMessageEvent) => {
    const message = readPageMessage(event.nativeEvent.data);
    if (message?.type === "drawn") onDrawn({ width: message.width, height: message.height, kind: message.kind });
    else if (message?.type === "failed") onFailed();
  };
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={zoom ? "auto" : "none"} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden testID="diagram-holder">
      <WebView
        source={page}
        originWhitelist={EVERY_ORIGIN}
        onShouldStartLoadWithRequest={isFigureDocument}
        onMessage={said}
        onError={onInterrupted ?? onFailed}
        onRenderProcessGone={onInterrupted ?? onFailed}
        onContentProcessDidTerminate={onInterrupted ?? onFailed}
        javaScriptEnabled
        javaScriptCanOpenWindowsAutomatically={false}
        domStorageEnabled={false}
        cacheEnabled={false}
        incognito
        sharedCookiesEnabled={false}
        thirdPartyCookiesEnabled={false}
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        geolocationEnabled={false}
        setSupportMultipleWindows={false}
        allowsLinkPreview={false}
        dataDetectorTypes={NO_DATA_DETECTORS}
        scrollEnabled={zoom}
        bounces={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        setBuiltInZoomControls={zoom}
        setDisplayZoomControls={false}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        // The diagram's text is part of the picture: the phone's text size must not reflow the page around it.
        textZoom={100}
        // Transparent until it draws: no white flash on a dark screen.
        style={st.web}
        testID="diagram-frame"
      />
    </View>
  );
});

const st = StyleSheet.create({
  web: { flex: 1, backgroundColor: "transparent" },
});
