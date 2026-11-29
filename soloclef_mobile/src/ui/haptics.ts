// Felt feedback (plan §3.6): on send, stop, approve and delete, and a light
// tick on a choice. Never on the web build; a phone without haptics ignores it.
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export type Feel = "choice" | "send" | "stop" | "approve" | "delete" | "error";

export function feel(kind: Feel): void {
  if (Platform.OS === "web") return;
  const done =
    kind === "choice"
      ? Haptics.selectionAsync()
      : kind === "send" || kind === "stop"
        ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
        : kind === "approve"
          ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          : kind === "delete"
            ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
            : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  done.catch(() => {});
}
