// A page's frame: the safe area at the top, on the theme's background. A
// tab's own page leaves the bottom to the tab bar; a page opened from a tab
// passes the bottom edge too, so nothing sits under the home indicator.
import type { ReactNode } from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";

import { useTheme } from "./theme/ThemeProvider";

export function Screen({ children, edges = ["top", "left", "right"], style, testID }: { children: ReactNode; edges?: Edge[]; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { colors } = useTheme();
  return (
    <SafeAreaView edges={edges} style={[{ flex: 1, backgroundColor: colors.bg }, style]} testID={testID}>
      {children}
    </SafeAreaView>
  );
}
