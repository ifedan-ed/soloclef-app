// The frame every tool and approval card sits in (the web's rounded-2xl
// border bg-muted/30 card): a title line with its subtitle, dividers between
// its sections, and a row of buttons. Read as one group by a screen reader
// unless the card holds controls of its own.
import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

import { Icon, type IconName } from "../../../ui/Icon";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { radius, space } from "../../../ui/theme/tokens";

export function CardFrame({ children, tone = "default", style, testID }: { children: ReactNode; tone?: "default" | "danger" | "warning"; style?: StyleProp<ViewStyle>; testID?: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const border = tone === "danger" ? colors.dangerText : tone === "warning" ? colors.warningText : colors.border;
  return (
    <View style={[st.card, { borderColor: border }, tone !== "default" && { borderWidth: 1 }, style]} testID={testID}>
      {children}
    </View>
  );
}

/** The card's first line: an icon, the title, and what it is up to. */
export function CardHead({ icon, iconColor, title, subtitle, right, tone = "default", testID }: { icon?: IconName; iconColor?: string; title: string; subtitle?: string | null; right?: ReactNode; tone?: "default" | "danger" | "muted"; testID?: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  return (
    <View style={st.head} testID={testID}>
      {icon ? (
        <View style={[st.iconBox, { backgroundColor: colors.muted }]}>
          <Icon name={icon} size={18} color={iconColor ?? colors.mutedFg} />
        </View>
      ) : null}
      <View style={st.titles}>
        <Text variant="label" tone={tone === "danger" ? "danger" : tone === "muted" ? "muted" : "default"} numberOfLines={2} testID={testID ? `${testID}-title` : undefined}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="muted" numberOfLines={3} testID={testID ? `${testID}-subtitle` : undefined}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function CardSection({ children, label, testID }: { children: ReactNode; label?: string; testID?: string }) {
  const st = useStyles();
  return (
    <View style={st.section} testID={testID}>
      {label ? (
        <Text variant="caption" tone="muted" style={st.sectionLabel}>
          {label}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

export function CardDivider() {
  const st = useStyles();
  return <View style={st.divider} />;
}

export function CardButtons({ children }: { children: ReactNode }) {
  const st = useStyles();
  return <View style={st.buttons}>{children}</View>;
}

/** A block of code or JSON inside a card, scrolling sideways. */
export function CardCode({ text, testID, max = 2000 }: { text: string; testID?: string; max?: number }) {
  const st = useStyles();
  const { colors } = useTheme();
  const shown = text.length > max ? `${text.slice(0, max)}…` : text;
  return (
    <View style={[st.code, { backgroundColor: colors.muted }]} testID={testID}>
      <Text variant="caption" style={st.codeText} selectable>
        {shown}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.panel, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "flex-start", gap: space[3], paddingHorizontal: space[4], paddingTop: space[4], paddingBottom: space[3] },
  iconBox: { width: 32, height: 32, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  titles: { flex: 1, minWidth: 0, gap: 2 },
  section: { paddingHorizontal: space[4], paddingVertical: space[3], gap: space[2] },
  sectionLabel: { textTransform: "uppercase", letterSpacing: 0.5 },
  divider: { height: 1, backgroundColor: c.border, marginHorizontal: space[4] },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space[2], paddingHorizontal: space[4], paddingVertical: space[3] },
  code: { borderRadius: radius.sm, padding: space[3] },
  codeText: { fontFamily: "Menlo", fontWeight: "400", lineHeight: 17 },
}));
