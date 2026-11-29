// A short line at the bottom of the screen that confirms a tap or says what
// went wrong, then goes. Read out politely by screen readers.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, StyleSheet } from "react-native";

import { feel } from "./haptics";
import { Text } from "./Text";
import { useTheme } from "./theme/ThemeProvider";
import { radius, space } from "./theme/tokens";

/** How long a toast stays: 2.8 s. docs/limits.md, "Interface". */
export const TOAST_MS = 2800;

type Show = (message: string, opts?: { error?: boolean }) => void;
const Ctx = createContext<Show>(() => {});

export function useToast(): Show {
  return useContext(Ctx);
}

export function ToastHost({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A toast still showing when the host goes (sign-out, a test's end) must not fade a view that is gone.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const show = useCallback<Show>(
    (text, opts) => {
      setMsg({ text, error: opts?.error });
      if (timer.current) clearTimeout(timer.current);
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
      timer.current = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setMsg(null)), TOAST_MS);
      AccessibilityInfo.announceForAccessibility(text);
      if (opts?.error) feel("error");
    },
    [opacity],
  );
  return (
    <Ctx.Provider value={show}>
      {children}
      {msg ? (
        <Animated.View
          pointerEvents="none"
          testID="toast"
          accessibilityLiveRegion="polite"
          style={[st.toast, { opacity, backgroundColor: msg.error ? colors.destructive : colors.primary }]}
        >
          <Text variant="label" style={{ color: msg.error ? colors.destructiveFg : colors.primaryFg, textAlign: "center" }}>
            {msg.text}
          </Text>
        </Animated.View>
      ) : null}
    </Ctx.Provider>
  );
}

const st = StyleSheet.create({
  toast: { position: "absolute", bottom: 104, left: space[5], right: space[5], borderRadius: radius.md, paddingVertical: space[3], paddingHorizontal: space[4], alignItems: "center" },
});
