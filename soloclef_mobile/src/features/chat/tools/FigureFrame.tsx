// One figure's drawing in the chat: its SVG on a page of its own in a
// WebView (why a WebView: lib/chat/figures.ts). The WebView is locked down
// as the interactive report's is, and more: no JavaScript at all, no
// storage, no cookies, no files, no zoom, no scrolling, no link previews, and
// it loads only its own page (isFigureDocument). It takes no touches either
// (pointerEvents "none" on its box): a swipe over a figure scrolls the chat,
// as a swipe over a picture does, and nothing inside can be tapped. A screen
// reader hears the card's own label (FigureCard.tsx), not the page.
//
// Memoised on the SVG: an answer that re-renders while the chat streams or
// scrolls keeps the same page, so the WebView never reloads for it.
// The browser build draws an <img> instead (FigureFrame.web.tsx).
import { memo, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";

import { figurePage, isFigureDocument } from "../../../lib/chat/figures";
import { NO_DATA_DETECTORS } from "../../../ui/webViewProps";

// Every URL reaches isFigureDocument: react-native-webview hands one that fails
// its whitelist to Linking.openURL by itself (lib/studio/report/navigation.ts).
const EVERY_ORIGIN = ["*"];

export const FigureFrame = memo(function FigureFrame({ svg, alt }: { svg: string; alt: string }) {
  const source = useMemo(() => ({ html: figurePage(svg, alt) }), [svg, alt]);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden testID="tool-figure-holder">
      <WebView
        source={source}
        originWhitelist={EVERY_ORIGIN}
        onShouldStartLoadWithRequest={isFigureDocument}
        javaScriptEnabled={false}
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
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        setBuiltInZoomControls={false}
        setDisplayZoomControls={false}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        // The figure's text is part of the picture: the phone's text size must not reflow the page around it.
        textZoom={100}
        // Transparent until the SVG draws (it brings its own background): no white flash on a dark screen.
        style={st.web}
        testID="tool-figure-frame"
      />
    </View>
  );
});

const st = StyleSheet.create({
  web: { flex: 1, backgroundColor: "transparent" },
});
