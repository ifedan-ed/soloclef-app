// Props every WebView of the app shares.
//
// Data detectors off, as a list. react-native-webview 13.16 turns a single
// value into a list on the iPhone only (WebView.ios.tsx); on Android the
// string reached the native props as it was, and parsing it as the list the
// native spec declares crashed the app (SIGSEGV in RNCWebViewProps,
// convertRawProp of dataDetectorTypes; EAS workflow run 01a21b85,
// 2026-11-27) as soon as a diagram, a chat figure or an interactive report
// was drawn. tests/webview-props.test.ts keeps the string form out.
import type { DataDetectorTypes } from "react-native-webview/lib/WebViewTypes";

export const NO_DATA_DETECTORS: DataDetectorTypes[] = ["none"];
