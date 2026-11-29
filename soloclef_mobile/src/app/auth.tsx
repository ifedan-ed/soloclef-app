// The sign-in sheet hands its one-time code back on soloclef://auth, and the
// sign-in screen reads it itself (WebBrowser.openAuthSessionAsync). On
// Android that link also reaches the router, so this screen steps straight
// back instead of showing "Unmatched Route". In the browser build it is the
// page the sign-in popup lands on, and hands the address back to the app.
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect } from "react";
import { Platform } from "react-native";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function AuthReturn() {
  useEffect(() => {
    if (Platform.OS === "web" && WebBrowser.maybeCompleteAuthSession().type === "success") return;
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, []);
  return null;
}
