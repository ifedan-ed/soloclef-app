// How wide a mind-map label is drawn. The browser build measures with a
// canvas in the font React Native for Web draws Text in ("System"), as the
// website measures its own pills; a phone has no synchronous text measure,
// so it estimates from the glyphs (layout.ts's estimateTextWidth), erring
// wide so a label never clips.
import { Platform } from "react-native";

import { estimateTextWidth, type MeasureText } from "./layout";

/** React Native for Web's "System" font. */
const WEB_SYSTEM_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export function textMeasurer(): MeasureText {
  if (Platform.OS !== "web" || typeof document === "undefined") return estimateTextWidth;
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return estimateTextWidth;
  return (text, fontSize, bold) => {
    // The pills draw labels at weight 500 and the centre at 600 (MindMapViewer.tsx).
    context.font = `${bold ? 600 : 500} ${fontSize}px ${WEB_SYSTEM_FONT}`;
    return context.measureText(text).width + 2;
  };
}
