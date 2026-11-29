// A time of day as two small number fields, hour and minute (24-hour),
// clamped as they are left: the web's <input type="time">, which a phone's
// browser build has no native wheel for. Each field is named for a screen
// reader ("Hour", "Minute") under the row's label.
import { useState } from "react";
import { Platform, TextInput, View } from "react-native";

import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { MAX_FONT_SCALE, radius, space, type } from "../../../ui/theme/tokens";

export function clampInt(raw: string, min: number, max: number, fallback = min): number {
  const value = Number.parseInt(raw, 10);
  if (Number.isNaN(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

const pad = (n: number) => String(n).padStart(2, "0");

export function TimeField({ label = "At time", hour, minute, onChange, testID }: { label?: string; hour: number; minute: number; onChange: (hour: number, minute: number) => void; testID: string }) {
  const st = useStyles();
  const { colors, scheme } = useTheme();
  const [h, setH] = useState(pad(hour));
  const [m, setM] = useState(pad(minute));
  // The time changed from outside (a preset read back): the fields follow it (React's "adjust state on a prop change" pattern).
  const [seen, setSeen] = useState({ hour, minute });
  if (seen.hour !== hour || seen.minute !== minute) {
    setSeen({ hour, minute });
    setH(pad(hour));
    setM(pad(minute));
  }
  const commit = (nextH: string, nextM: string) => {
    const hh = clampInt(nextH, 0, 23, hour);
    const mm = clampInt(nextM, 0, 59, minute);
    setH(pad(hh));
    setM(pad(mm));
    if (hh !== hour || mm !== minute) onChange(hh, mm);
  };
  const input = (value: string, set: (v: string) => void, name: string, id: string, onEnd: () => void) => (
    <TextInput
      testID={id}
      value={value}
      onChangeText={(t) => set(t.replace(/[^0-9]/g, "").slice(0, 2))}
      onBlur={onEnd}
      onSubmitEditing={onEnd}
      keyboardType="number-pad"
      returnKeyType="done"
      maxLength={2}
      selectTextOnFocus
      accessibilityLabel={`${label}: ${name}`}
      keyboardAppearance={scheme}
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      placeholderTextColor={colors.mutedFg}
      style={[st.input, { color: colors.fg, borderColor: colors.input, backgroundColor: colors.bg }, Platform.OS === "web" && st.noOutline]}
    />
  );
  return (
    <View style={st.wrap}>
      <Text variant="label">{label}</Text>
      <View style={st.row} testID={testID}>
        {input(h, setH, "Hour", `${testID}-hour`, () => commit(h, m))}
        <Text variant="heading" tone="muted" accessibilityElementsHidden importantForAccessibility="no">
          :
        </Text>
        {input(m, setM, "Minute", `${testID}-minute`, () => commit(h, m))}
        <Text variant="caption" tone="muted" style={st.hint}>
          24-hour clock
        </Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  wrap: { gap: space[1] },
  row: { flexDirection: "row", alignItems: "center", gap: space[2] },
  input: { ...type.body, width: 64, minHeight: 48, textAlign: "center", borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space[2], paddingVertical: space[2] },
  hint: { marginLeft: space[1] },
  noOutline: { outlineWidth: 0, outlineStyle: "solid" },
}));
