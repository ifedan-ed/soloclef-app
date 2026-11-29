// The frame every settings page shares: the header (Back, the title, a line
// under it when the page gives one, an action on the right), then the page's body
// as a scrolling column with the gutter, or what a failed read shows
// (Problem with Retry). A page with text fields scrolls in a KeyboardRoom,
// so the field being typed in stays above the keyboard. Wider than 768 pt
// (an iPad), the column is centred and capped, as the web's settings column is.
// Pull to refresh shows its spinner for the pull only (ui/usePullRefresh.ts):
// a page opening on what the phone kept, or the 60 s resync, reads again quietly.
import type { ReactNode } from "react";
import { RefreshControl, ScrollView, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";

import { Header } from "../../ui/Header";
import { KeyboardScroll } from "../../ui/KeyboardRoom";
import { Loading, Problem } from "../../ui/Problem";
import { Screen } from "../../ui/Screen";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { usePullRefresh } from "../../ui/usePullRefresh";
import { gutter, space } from "../../ui/theme/tokens";

/** From this width a settings column is centred and capped at COLUMN_MAX (plan §1: docked layout at 768 pt). docs/limits.md. */
export const WIDE_FROM = 768;
export const COLUMN_MAX = 720;

export function SettingsPage({ title, subtitle, right, testID, children, error, onRetry, loading, onRefresh, keyboard, footer, contentStyle, fallback = "Couldn't load this page." }: {
  title: string;
  /** Under the title, when the page has a line to say there. */
  subtitle?: string | null;
  right?: ReactNode;
  testID: string;
  children?: ReactNode;
  /** A failed read: the server's sentence and Retry replace the body. */
  error?: unknown;
  onRetry?: () => void;
  /** A read on its way with nothing to show yet: a spinner after 250 ms. */
  loading?: boolean;
  /** Pull to refresh: what it returns (the refetches' promise) keeps the spinner up until it settles. */
  onRefresh?: () => unknown;
  /** The body has text fields: scroll in a KeyboardRoom. */
  keyboard?: boolean;
  /** A bar under the body (Save), riding above the keyboard. */
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  fallback?: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE_FROM;
  const column = [st.body, wide && st.wideBody, contentStyle];
  const pull = usePullRefresh(onRefresh);
  const refresh = onRefresh ? <RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.mutedFg} /> : undefined;
  let body: ReactNode;
  if (error) body = <Problem error={error} fallback={fallback} onRetry={onRetry} testID={`${testID}-problem`} />;
  else if (loading) body = <Loading on testID={`${testID}-loading`} />;
  else if (keyboard) {
    body = (
      <KeyboardScroll contentContainerStyle={column} refreshControl={refresh} footer={footer} testID={`${testID}-scroll`}>
        {children}
      </KeyboardScroll>
    );
  } else {
    body = (
      <View style={st.fill}>
        <ScrollView contentContainerStyle={column} refreshControl={refresh} keyboardShouldPersistTaps="handled" testID={`${testID}-scroll`}>
          {children}
        </ScrollView>
        {footer}
      </View>
    );
  }
  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID={testID}>
      {/* The header's own padding suits icon buttons; a labelled button on the right gets the gutter's room from the edge. */}
      <Header title={title} subtitle={subtitle ?? undefined} right={right ? <View style={st.right}>{right}</View> : undefined} />
      {body}
    </Screen>
  );
}

/** A bar at the bottom of a page: Save, or Save and Reset. */
export function PageFooter({ children, testID }: { children: ReactNode; testID?: string }) {
  const st = useStyles();
  return (
    <View style={st.footer} testID={testID}>
      {children}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  fill: { flex: 1 },
  right: { paddingRight: space[3] },
  body: { padding: gutter, paddingBottom: space[10], gap: space[4] },
  wideBody: { alignSelf: "center", width: "100%", maxWidth: COLUMN_MAX },
  footer: { flexDirection: "row", gap: space[2], padding: gutter, paddingTop: space[3], borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bg },
}));
