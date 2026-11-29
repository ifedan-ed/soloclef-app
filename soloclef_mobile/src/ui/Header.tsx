// The top bar of a page opened from a tab: Back, the title (with an optional
// line under it), and actions on the right. The title is the page's header
// for screen readers.
//
// `large`: a tab's own page (Notebooks, Notes, Automations, Inbox, More):
// no Back, the title large at the screen's gutter, no rule under it, its
// round buttons at the right edge as on the small bar. The tabs had three sizes of title between them
// (on the iPhone simulator, 2026-11-12, More's was the small bar a page
// opened from a tab has); every tab's page now draws its title here, so
// they stay one.
import { router } from "expo-router";
import type { ReactNode } from "react";
import { View } from "react-native";

import { IconButton } from "./IconButton";
import { Text } from "./Text";
import { makeStyles } from "./theme/ThemeProvider";
import { gutter, space, TOUCH } from "./theme/tokens";

export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

export function Header({ title, subtitle, left, right, onBack, large = false, testID = "header" }: {
  title: string;
  subtitle?: string;
  /** Instead of Back (a tab's own page has none). */
  left?: ReactNode | null;
  right?: ReactNode;
  onBack?: () => void;
  /** A tab's own page: the large title, with no Back (see the top of the file). */
  large?: boolean;
  testID?: string;
}) {
  const st = useStyles();
  if (large) {
    return (
      <View style={st.largeBar} testID={testID}>
        <View style={st.titles}>
          <Text variant="title" accessibilityRole="header" numberOfLines={1} testID={`${testID}-title`}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="caption" tone="muted" numberOfLines={1} testID={`${testID}-subtitle`}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right ? <View style={st.right}>{right}</View> : null}
      </View>
    );
  }
  return (
    <View style={st.bar} testID={testID}>
      {left === undefined ? <IconButton icon="back" label="Back" onPress={onBack ?? goBack} testID={`${testID}-back`} /> : left}
      <View style={[st.titles, left === null && { paddingLeft: space[2] }]}>
        <Text variant="subheading" accessibilityRole="header" numberOfLines={1} testID={`${testID}-title`}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="muted" numberOfLines={1} testID={`${testID}-subtitle`}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={st.right}>{right}</View> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  bar: { flexDirection: "row", alignItems: "center", gap: space[1], minHeight: 52, paddingHorizontal: space[1], backgroundColor: c.bg, borderBottomWidth: 1, borderBottomColor: c.border },
  // The title at the gutter; the round buttons' own 44 pt boxes make the room at the right, as on the small bar.
  largeBar: { flexDirection: "row", alignItems: "center", gap: space[1], minHeight: TOUCH + 8, paddingLeft: gutter, paddingRight: space[1], paddingTop: space[1], backgroundColor: c.bg },
  titles: { flex: 1, minWidth: 0 },
  right: { flexDirection: "row", alignItems: "center" },
}));
