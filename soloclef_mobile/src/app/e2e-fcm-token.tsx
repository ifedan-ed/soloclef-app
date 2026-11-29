// The device check of a real Android push (.maestro/fcm/direct.yaml), in
// builds with the "e2e" profile only (eas.json): it shows this phone's own
// FCM registration token, the one lib/push/register.ts registers, so the
// flow can hand it to a sender on the test machine, which pushes it straight
// through Google's FCM with the server's own sender (soloclef_notify/fcm).
// That proves the build carries Firebase (google-services.json from the EAS
// variable, app.config.ts), that Google hands the app a token, and that a
// data-only FCM message is shown in the "soloclef" channel. The channel is
// made first, as registering does. Any other build goes to the start.
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";

import { pushNative } from "@/lib/push/native";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { makeStyles } from "@/ui/theme/ThemeProvider";
import { gutter, space } from "@/ui/theme/tokens";

export { ErrorBoundary } from "@/ui/ScreenError";

const E2E = process.env.EXPO_PUBLIC_E2E === "1";

export default function E2EFcmToken() {
  const st = useStyles();
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!(E2E && Platform.OS === "android")) {
      router.replace("/");
      return;
    }
    pushNative
      .ensureChannel()
      .then(() => pushNative.devicePushToken())
      .then(setToken, (e: unknown) => setFailed(e instanceof Error ? e.message || e.name : String(e)));
  }, []);
  if (!(E2E && Platform.OS === "android")) return null;
  return (
    <Screen testID="screen-e2e-fcm-token">
      <View style={st.body}>
        {failed !== null ? (
          <Text tone="danger" accessibilityRole="alert" testID="e2e-fcm-token-error">
            {`No FCM token: ${failed}`}
          </Text>
        ) : token === null ? (
          <Text tone="muted">{"Asking Google for this phone's token…"}</Text>
        ) : (
          <Text selectable testID="e2e-fcm-token">
            {token}
          </Text>
        )}
      </View>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: gutter, gap: space[2] },
}));
