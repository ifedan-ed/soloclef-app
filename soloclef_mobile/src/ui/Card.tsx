// A bordered block on a page (the web's Card): one automation, one run, one
// member, one invite, one connector, a plan, a setting group. Pressable when
// it opens something; an optional heading read as a header. Also the small
// pieces that sit in one: CardTitle, CardActions, Badge and Bar.
// (One component for what the account, automations and settings screens each
// need.)
import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";

import { feel } from "./haptics";
import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { radius, space } from "./theme/tokens";

export function Card({ children, onPress, label, hint, title, highlighted, style, testID }: {
  children: ReactNode;
  /** Makes the whole card a button. */
  onPress?: () => void;
  /** What a screen reader calls the card when it is a button. */
  label?: string;
  hint?: string;
  /** A small heading at the top, in capitals, read as a header. */
  title?: string;
  /** The border in the text colour (the plan in use, the chosen one). */
  highlighted?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const heading = title ? (
    <Text variant="caption" tone="muted" accessibilityRole="header" style={st.title}>
      {title.toUpperCase()}
    </Text>
  ) : null;
  if (!onPress) {
    return (
      <View style={[st.card, highlighted && st.highlighted, style]} testID={testID} accessibilityLabel={title}>
        {heading}
        {children}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityHint={hint}
      onPress={() => {
        feel("choice");
        onPress();
      }}
      style={({ pressed }) => [st.card, highlighted && st.highlighted, pressed && { backgroundColor: colors.muted }, style]}
    >
      {heading}
      {children}
    </Pressable>
  );
}

/** A card's title row: the heading (read as one) and, at the right, an action or a count. */
export function CardTitle({ title, subtitle, right, testID }: { title: string; subtitle?: string; right?: ReactNode; testID?: string }) {
  const st = useStyles();
  return (
    <View style={st.titleRow} testID={testID}>
      <View style={st.titles}>
        <Text variant="subheading" accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="muted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** A row of buttons under a card's text, wrapping on a narrow phone. */
export function CardActions({ children }: { children: ReactNode }) {
  const st = useStyles();
  return <View style={st.actions}>{children}</View>;
}

/** A small pill: a status, a kind, "Expired". */
export function Badge({ label, tone = "muted", testID }: { label: string; tone?: "muted" | "brand" | "danger" | "success" | "warning"; testID?: string }) {
  const st = useStyles();
  return (
    <View style={[st.badge, tone === "brand" && st.badgeBrand]} testID={testID}>
      <Text variant="caption" tone={tone === "brand" ? "inverse" : tone === "muted" ? "default" : tone}>
        {label}
      </Text>
    </View>
  );
}

/** A thin bar: how much of something is left. */
export function Bar({ percent, label, testID }: { percent: number; label: string; testID?: string }) {
  const st = useStyles();
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <View style={st.bar} accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: value }} testID={testID}>
      <View style={[st.barFill, { width: `${value}%` }]} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, padding: space[3], gap: space[2] },
  highlighted: { borderColor: c.fg },
  title: { letterSpacing: 0.5 },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  titles: { flex: 1, minWidth: 0, gap: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2], paddingTop: space[1] },
  badge: { alignSelf: "flex-start", borderRadius: radius.pill, backgroundColor: c.muted, paddingHorizontal: space[2], paddingVertical: 2 },
  badgeBrand: { backgroundColor: c.primary },
  bar: { height: 8, borderRadius: 4, backgroundColor: c.muted, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 4, backgroundColor: c.brand },
}));
