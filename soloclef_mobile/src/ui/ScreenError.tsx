// What a screen shows when it falls over (expo-router's ErrorBoundary,
// exported by every route): one sentence and Try again. It leaves a trace on
// the server with no content (lib/errors/clientErrors.ts). The e2e build
// (simulator and emulator tests only: eas.json's e2e profile, and updates
// published to its channel with EXPO_PUBLIC_E2E=1) also says what was thrown,
// so a device test's screenshot names it: on the iPhone simulator a broken
// Studio and Notes tab said only the sentence (2026-10-10). No other build
// shows it: the message can quote what was typed or read.
//
// Try again asks the server afresh for what the screen read before it fell
// over (lib/cache/readTracker.ts), then draws it again: a screen that fell
// over on a cached answer comes back on a fresh one, not on the same value.
import { usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { readTracker } from "../lib/cache/readTracker";
import { reportScreenError } from "../lib/errors/clientErrors";
import { Button } from "./Button";
import { Text } from "./Text";
import { makeStyles } from "./theme/ThemeProvider";
import { gutter, space } from "./theme/tokens";

/** Builds made for the device tests only (eas.json's e2e profile). */
const E2E = process.env.EXPO_PUBLIC_E2E === "1";

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const st = useStyles();
  const pathname = usePathname();
  // When the screen fell over: this shows the moment it did (React mounts it in the same commit).
  const [crashedAt] = useState(() => Date.now());
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    reportScreenError(error, pathname);
  }, [error, pathname]);
  const tryAgain = async () => {
    setRetrying(true);
    try {
      await readTracker.recover(crashedAt);
    } finally {
      setRetrying(false);
    }
    await retry();
  };
  return (
    <View style={st.box} testID="screen-error">
      <Text variant="heading" accessibilityRole="header">
        Something went wrong on this screen
      </Text>
      <Text tone="muted">The rest of the app still works. Try again, or go back.</Text>
      {E2E ? (
        <Text variant="caption" tone="muted" selectable testID="screen-error-detail">
          {`${error.name || "Error"}: ${error.message}`}
        </Text>
      ) : null}
      <Button label="Try again" icon="refresh" kind="secondary" onPress={() => void tryAgain()} busy={retrying} testID="screen-error-retry" />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { flex: 1, padding: gutter, gap: space[3], justifyContent: "center", backgroundColor: c.bg },
}));
