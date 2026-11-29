// The browser build's stand-in for the figure's WebView (react-native-webview
// has no web implementation): the same SVG as an <img> from a data URL, which
// a browser draws as the WebView's engine does and which runs nothing. Only
// for the browser tests and screenshots.
import { memo, useMemo } from "react";

import { svgDataUrl } from "../../../lib/chat/figures";

export const FigureFrame = memo(function FigureFrame({ svg, alt }: { svg: string; alt: string }) {
  const src = useMemo(() => svgDataUrl(svg), [svg]);
  return <img src={src} alt={alt} draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", pointerEvents: "none" }} data-testid="tool-figure-frame" />;
});
