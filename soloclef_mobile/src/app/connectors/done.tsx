// Where the browser hand-off comes back after a connector's sign-in (plan
// §4.3: soloclef://connectors/done?purpose&status). openAuthSessionAsync reads
// it and the connector page (features/settings/connectors/handoff.ts) says
// how it went; on Android the link also reaches the router, so this steps
// back. In the browser build it is the page the popup lands on, and hands the
// address back to the app, as the sign-in return (app/auth.tsx) does.
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect } from "react";
import { Platform } from "react-native";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function ConnectorsDone() {
  useEffect(() => {
    if (Platform.OS === "web" && WebBrowser.maybeCompleteAuthSession().type === "success") return;
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, []);
  return null;
}
