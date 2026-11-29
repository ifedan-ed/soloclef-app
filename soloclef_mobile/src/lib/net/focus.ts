// React Query's "focused" is the app being in front (AppState active), so a
// screen's polling stops while the app is in the background and resumes when
// it is back (the TanStack Query guide for React Native).
import { focusManager } from "@tanstack/react-query";
import { AppState, Platform } from "react-native";

if (Platform.OS !== "web") {
  focusManager.setEventListener((setFocused) => {
    const sub = AppState.addEventListener("change", (state) => setFocused(state === "active"));
    return () => sub.remove();
  });
}
