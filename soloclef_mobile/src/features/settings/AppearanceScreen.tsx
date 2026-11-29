// More → Appearance: the theme (light, dark or the phone's own), the language
// (the web's six) and whether chat messages show their time. All three are
// kept on this phone, as the web keeps them in the browser: another phone
// keeps its own.
import { Pressable, ScrollView, View } from "react-native";

import { LANGUAGES, setLocale, useLocale } from "../../lib/i18n/locale";
import { Header } from "../../ui/Header";
import { Icon } from "../../ui/Icon";
import { Screen } from "../../ui/Screen";
import { Segmented } from "../../ui/Segmented";
import { SwitchRow } from "../../ui/SwitchRow";
import { Text } from "../../ui/Text";
import { feel } from "../../ui/haptics";
import type { Appearance } from "../../ui/theme/appearance";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space, TOUCH } from "../../ui/theme/tokens";
import { useColumn } from "../../ui/layout/useWide";
import { useShowTimestamps } from "./chatPrefs";

export function AppearanceScreen() {
  const st = useStyles();
  const column = useColumn();
  const { appearance, setAppearance } = useTheme();
  const locale = useLocale();
  const [timestamps, setTimestamps] = useShowTimestamps();
  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-you-appearance">
      <Header title="Appearance" />
      <ScrollView contentContainerStyle={[st.body, column]}>
        <Text variant="label" accessibilityRole="header">
          Theme
        </Text>
        <Segmented<Appearance>
          value={appearance}
          onChange={setAppearance}
          label="Theme"
          testID="appearance-theme"
          options={[
            { value: "system", label: "System", testID: "appearance-system" },
            { value: "light", label: "Light", testID: "appearance-light" },
            { value: "dark", label: "Dark", testID: "appearance-dark" },
          ]}
        />

        <Text variant="label" accessibilityRole="header" style={st.sectionTitle}>
          Language
        </Text>
        <View style={st.group} accessibilityRole="radiogroup" accessibilityLabel="Language">
          {LANGUAGES.map((lang, i) => {
            const on = lang.code === locale;
            return (
              <Pressable
                key={lang.code}
                testID={`appearance-lang-${lang.code}`}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={lang.name}
                onPress={() => {
                  if (on) return;
                  feel("choice");
                  setLocale(lang.code);
                }}
                style={({ pressed }) => [st.row, i > 0 && st.rowBorder, pressed && st.pressed]}
              >
                <Text style={st.rowText}>{lang.name}</Text>
                {on ? <Icon name="check" size={20} /> : null}
              </Pressable>
            );
          })}
        </View>
        <Text variant="small" tone="muted">
          What the server words (plan names, usage labels, its messages) comes in this language. The app&apos;s own words are in English.
        </Text>

        <Text variant="label" accessibilityRole="header" style={st.sectionTitle}>
          Chat
        </Text>
        <SwitchRow label="Show message timestamps" detail="The time under each message in a chat." value={timestamps} onChange={setTimestamps} testID="appearance-timestamps" />
        <Text variant="small" tone="muted">
          Kept on this phone.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
  sectionTitle: { marginTop: space[3] },
  group: { borderWidth: 1, borderColor: c.border, borderRadius: radius.md, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", minHeight: TOUCH + 4, paddingHorizontal: space[4], gap: space[3], backgroundColor: c.card },
  rowBorder: { borderTopWidth: 1, borderTopColor: c.border },
  pressed: { backgroundColor: c.muted },
  rowText: { flex: 1 },
}));
