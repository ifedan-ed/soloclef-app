// A value as pretty JSON in a monospace box, selectable, with Copy; the
// "View raw" of a run's error, output, artifacts and inputs (the web's
// JsonView, read-only). Long values are capped at JSON_BLOCK_MAX_CHARS and
// say so, so a huge artifact list doesn't hold the screen.
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";

import { Icon } from "../../ui/Icon";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { radius, space, TOUCH } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";

/** The longest JSON drawn on a run page: 20 000 characters, then "…". docs/limits.md, "Interface" (Automations). */
export const JSON_BLOCK_MAX_CHARS = 20_000;

export function prettyJson(value: unknown, max = JSON_BLOCK_MAX_CHARS): { text: string; cut: boolean } {
  let text: string;
  try {
    text = JSON.stringify(value, null, 2) ?? "null";
  } catch {
    text = String(value);
  }
  return text.length > max ? { text: `${text.slice(0, max)}…`, cut: true } : { text, cut: false };
}

export function JsonBlock({ value, testID }: { value: unknown; testID?: string }) {
  const st = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { text, cut } = prettyJson(value);
  return (
    <View style={st.box} testID={testID}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.scroll}>
        <Text variant="small" selectable style={[st.mono, { color: colors.fg }]}>
          {text}
        </Text>
      </ScrollView>
      <View style={st.foot}>
        {cut ? (
          <Text variant="caption" tone="muted">
            Shortened to {JSON_BLOCK_MAX_CHARS.toLocaleString()} characters.
          </Text>
        ) : (
          <View />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Copy JSON"
          onPress={() => void Clipboard.setStringAsync(prettyJson(value, Infinity).text).then(() => toast("Copied"))}
          style={st.copy}
          testID={testID ? `${testID}-copy` : undefined}
        >
          <Icon name="copy" size={16} color={colors.mutedFg} />
          <Text variant="caption" tone="muted">
            Copy
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/** "View raw" / "Hide raw": a JsonBlock behind a toggle (collapsed by default). */
export function RawToggle({ value, testID }: { value: unknown; testID: string }) {
  const st = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <View style={st.raw}>
      <Pressable accessibilityRole="button" accessibilityLabel={open ? "Hide raw" : "View raw"} aria-expanded={open} onPress={() => setOpen((v) => !v)} style={st.link} testID={`${testID}-toggle`}>
        <Icon name={open ? "up" : "down"} size={14} />
        <Text variant="caption" tone="muted">
          {open ? "Hide raw" : "View raw"}
        </Text>
      </Pressable>
      {open ? <JsonBlock value={value} testID={testID} /> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { borderRadius: radius.sm, backgroundColor: c.muted, paddingTop: space[2], paddingHorizontal: space[3], maxHeight: 320 },
  scroll: { paddingBottom: space[1] },
  mono: { fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }), fontSize: 12, lineHeight: 17 },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  copy: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: TOUCH - 8, paddingHorizontal: space[1] },
  raw: { gap: space[1] },
  link: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: TOUCH - 8, alignSelf: "flex-start" },
}));
