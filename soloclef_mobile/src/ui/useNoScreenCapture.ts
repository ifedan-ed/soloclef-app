// Screen capture is blocked while a secret shows, such as a new API key
// (plan §9): screenshots come out black and the app switcher shows nothing.
// Each secret holds its own key so one going keeps another's block. Nothing
// on the web build (there is nothing to block).
import * as ScreenCapture from "expo-screen-capture";
import { useEffect } from "react";
import { Platform } from "react-native";

export function useNoScreenCapture(active: boolean, key: string): void {
  useEffect(() => {
    if (!active || Platform.OS === "web") return;
    ScreenCapture.preventScreenCaptureAsync(key).catch(() => {});
    return () => {
      ScreenCapture.allowScreenCaptureAsync(key).catch(() => {});
    };
  }, [active, key]);
}
