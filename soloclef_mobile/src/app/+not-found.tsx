// A link the app has no screen for: say so, with a way home.
import { router } from "expo-router";
import { View } from "react-native";

import { Button } from "@/ui/Button";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { gutter, space } from "@/ui/theme/tokens";

export { ErrorBoundary } from "@/ui/ScreenError";

export default function NotFound() {
  return (
    <Screen testID="screen-not-found">
      <View style={{ padding: gutter, gap: space[3], flex: 1, justifyContent: "center" }}>
        <Text variant="heading" accessibilityRole="header">
          This link doesn&apos;t open anything in the app
        </Text>
        <Button label="Go to Notebooks" onPress={() => router.replace("/")} testID="not-found-home" />
      </View>
    </Screen>
  );
}
