// While someone is signed in and the app is in front, the server holds back
// pushes (presence.ts). Mounted once, beside usePushLifecycle in
// app/(app)/_layout.tsx; signing out stops it, with a last "gone".
import { useEffect } from "react";
import { AppState } from "react-native";

import { presenceClientId, sendPresence, startPresence } from "./presence";

export function usePresenceHeartbeat(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) return;
    const clientId = presenceClientId();
    return startPresence({ appState: AppState, send: (active) => sendPresence(clientId, active) });
  }, [signedIn]);
}
