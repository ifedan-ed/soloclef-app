// A setting whose value is picked from a list: the label, the current value,
// and a chevron; tapping opens the choose sheet (features/sheets/
// ChooseSheet.tsx) or, inside a sheet, a choice page of that sheet
// (sheets/SheetChoice.tsx). The web's <Select>, as a row.
import { Pressable, View } from "react-native";

import { openSheet } from "../features/sheets/catalog";
import type { Choice } from "./ChoiceList";
import { feel } from "./haptics";
import { Icon } from "./Icon";
import { useSheetChoice } from "./sheets/SheetChoice";
import { Text } from "./Text";
import { makeStyles, useTheme } from "./theme/ThemeProvider";
import { radius, space, TOUCH } from "./theme/tokens";

export function Select({ label, hint, options, value, onChange, disabled, placeholder = "Choose…", testID }: {
  label: string;
  hint?: string;
  options: Choice[];
  value: string | null | undefined;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  testID: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const inSheet = useSheetChoice();
  const current = options.find((o) => o.value === value);
  return (
    <View style={st.wrap}>
      <Text variant="label">{label}</Text>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? placeholder}`}
        accessibilityHint="Opens the choices"
        aria-disabled={!!disabled}
        disabled={disabled}
        onPress={() => {
          feel("choice");
          const request = { title: label, options, value: value ?? null, onChoose: onChange, testID: `${testID}-choose` };
          if (inSheet) inSheet(request);
          else openSheet("choose", request);
        }}
        style={({ pressed }) => [st.field, { borderColor: colors.input, backgroundColor: pressed ? colors.muted : colors.bg, opacity: disabled ? 0.5 : 1 }]}
      >
        <Text numberOfLines={1} tone={current ? "default" : "muted"} style={st.value} testID={`${testID}-value`}>
          {current?.label ?? placeholder}
        </Text>
        {/* A page of the sheet it sits in (forward), or a sheet of its own (down). */}
        <Icon name={inSheet ? "forward" : "down"} size={18} color={colors.mutedFg} />
      </Pressable>
      {hint ? (
        <Text variant="caption" tone="muted" testID={`${testID}-hint`}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  wrap: { gap: space[1] },
  field: { flexDirection: "row", alignItems: "center", minHeight: TOUCH + 4, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space[3], gap: space[2] },
  value: { flex: 1 },
}));
