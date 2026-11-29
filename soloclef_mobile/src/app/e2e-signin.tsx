// The device tests' way in, in builds with the "e2e" profile only (eas.json):
// the test account's refresh token arrives in a link and is kept as a
// sign-in would keep it. Any other build sends the link to the start.
//
// While the token is being kept the page says so, and if keeping it fails it
// says why (`e2e-signin-error`), so a tour's screenshot names the problem: a
// tour run once sat for 50 s on a blank page here (2026-10-10, run 01a1260e),
// the failure swallowed. The link opened again with the same token does not
// run this again (the route's params are the same), so the error stays up.
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api/instance";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { makeStyles } from "@/ui/theme/ThemeProvider";
import { gutter, space } from "@/ui/theme/tokens";

export { ErrorBoundary } from "@/ui/ScreenError";

const E2E = process.env.EXPO_PUBLIC_E2E === "1";

export default function E2ESignIn() {
  const st = useStyles();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { completeSignIn } = useSession();
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!(E2E && token)) {
      router.replace("/");
      return;
    }
    api.adoptRefreshToken(token).then(
      () => {
        completeSignIn();
        router.replace("/");
      },
      (e: unknown) => setFailed(e instanceof Error ? e.message || e.name : String(e)),
    );
  }, [token, completeSignIn]);
  if (!(E2E && token)) return null;
  return (
    <Screen testID="screen-e2e-signin">
      <View style={st.body}>
        {failed === null ? (
          <Text tone="muted" testID="e2e-signin-waiting">
            Signing in the test account…
          </Text>
        ) : (
          <Text tone="danger" accessibilityRole="alert" testID="e2e-signin-error">
            {`The test sign-in failed: ${failed}`}
          </Text>
        )}
      </View>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: gutter, gap: space[2] },
}));
