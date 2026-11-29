// The device tests' stand-in for a push (.maestro/push-deep-link.yaml), in
// builds with the "e2e" profile only (eas.json): a link
// soloclef://e2e-push?title=…&path=…&ws=… schedules a local notification
// shaped as the server's (backend app/push/message.py: a generic title, a
// body, data {kind, path, v, ws}) a few seconds later, so the flow can send
// the app to the background and tap it. A tap on it runs the same code as a
// tap on a real push (lib/push/usePush.ts). Any other build goes to the
// start. A real push needs the EAS project and APNs/FCM credentials
// (docs/push.md).
import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";

import { pushNative } from "@/lib/push/native";

export { ErrorBoundary } from "@/ui/ScreenError";

const E2E = process.env.EXPO_PUBLIC_E2E === "1";
/** How long after the link the test push shows: time for the flow to press Home. Device tests only; docs/limits.md, "Inbox and push". */
const E2E_PUSH_DELAY_S = 4;

export default function E2EPush() {
  const { title, path, ws, kind } = useLocalSearchParams<{ title?: string; path?: string; ws?: string; kind?: string }>();
  useEffect(() => {
    if (E2E && title && path) {
      const data: Record<string, unknown> = { kind: kind || "answer", path, v: 1 };
      if (ws && /^\d+$/.test(ws)) data.ws = Number(ws);
      void pushNative.scheduleLocal({ title, body: "Test push from the device tests.", data }, E2E_PUSH_DELAY_S).catch(() => {});
    }
    router.replace("/");
  }, [title, path, ws, kind]);
  return null;
}
