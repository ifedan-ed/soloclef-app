// Where the Drive Picker hand-off comes back (plan §4.3:
// soloclef://drive/done?count). openAuthSessionAsync reads it; on Android the
// link also reaches the router, so this steps back. In the browser build it
// is the page the hand-off's popup lands on, and hands the address back to
// the app (as auth.tsx does). On a phone: spike S9.
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect } from "react";
import { Platform } from "react-native";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function DriveDone() {
  useEffect(() => {
    if (Platform.OS === "web" && WebBrowser.maybeCompleteAuthSession().type === "success") return;
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, []);
  return null;
}
