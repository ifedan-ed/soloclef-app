// The round button that brings the conversation back to its end (PedsHub
// Tools' JumpToBottom): the list never follows a growing answer by itself
// (plan §3.4), so this shows once the end is more than JUMP_AFTER_PT away.
import { Pressable, StyleSheet } from "react-native";

import { feel } from "../../../ui/haptics";
import { Icon } from "../../../ui/Icon";
import { useTheme } from "../../../ui/theme/ThemeProvider";

/** Further than this from the end of the conversation, Jump to latest shows: 200 pt. docs/limits.md, "Chat". */
export const JUMP_AFTER_PT = 200;

export function JumpToLatest({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID="jump-to-latest"
      accessibilityRole="button"
      accessibilityLabel="Jump to the latest message"
      onPress={() => {
        feel("choice");
        onPress();
      }}
      style={({ pressed }) => [st.button, { backgroundColor: colors.card, borderColor: colors.border }, pressed && { backgroundColor: colors.muted }]}
    >
      <Icon name="toLatest" size={20} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  button: { position: "absolute", alignSelf: "center", bottom: 12, width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
});
