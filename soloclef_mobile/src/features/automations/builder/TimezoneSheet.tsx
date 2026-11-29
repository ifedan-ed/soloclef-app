// The timezone picker: a search box over the bundled IANA list (lib/
// timezones.ts; Hermes lacks Intl.supportedValuesOf), the phone's own zone
// first, the chosen one ticked. The choice is handed back once the sheet
// has gone. A search matches any part of the name, "new york" as well as
// "New_York".
import { useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";

import { feel } from "../../../ui/haptics";
import { Field } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import type { SheetContentProps } from "../../../ui/sheets/SheetHost";
import { SheetHeader } from "../../../ui/sheets/Sheet";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space, TOUCH } from "../../../ui/theme/tokens";
import { getDefaultTimezone } from "../lib/builderSchema";
import { TIMEZONES } from "../lib/timezones";

/** The rows the list shows at once (it is scrolled; a search narrows it): 120. docs/limits.md, "Interface" (Automations). */
export const TIMEZONE_ROWS = 120;

/** The zones matching a search, the phone's own first; all of them with no search. */
export function searchTimezones(query: string, own: string, zones: readonly string[] = TIMEZONES): string[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, "_");
  const hits = q ? zones.filter((z) => z.toLowerCase().includes(q)) : [...zones];
  if (!q && zones.includes(own)) return [own, ...hits.filter((z) => z !== own)];
  return hits;
}

export type TimezoneProps = { value: string; onChoose: (zone: string) => void; testID?: string };

export function TimezoneSheet({ props, close }: SheetContentProps<TimezoneProps>) {
  const st = useStyles();
  const testID = props.testID ?? "timezone";
  const [query, setQuery] = useState("");
  const own = useMemo(() => getDefaultTimezone(), []);
  const hits = useMemo(() => searchTimezones(query, own), [query, own]);
  return (
    <View style={st.sheet}>
      <SheetHeader title="Timezone" onClose={() => close()} testID={testID} />
      <View style={st.search}>
        <Field label="Search timezones" hideLabel placeholder="Search, e.g. Kigali or New York" value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} returnKeyType="search" testID={`${testID}-search`} />
        <Text variant="caption" tone="muted" testID={`${testID}-count`}>
          {hits.length === 0 ? "No timezone found." : hits.length === TIMEZONES.length ? `${hits.length} timezones` : `${hits.length} of ${TIMEZONES.length}`}
        </Text>
      </View>
      <FlatList
        data={hits.slice(0, TIMEZONE_ROWS)}
        keyExtractor={(z) => z}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={24}
        renderItem={({ item: zone }) => {
          const on = zone === props.value;
          return (
            <Pressable
              testID={`${testID}-${zone}`}
              accessibilityRole="button"
              accessibilityLabel={zone === own ? `${zone}, this phone's timezone` : zone}
              aria-selected={on}
              onPress={() => {
                feel("choice");
                close(() => {
                  if (!on) props.onChoose(zone);
                });
              }}
              style={({ pressed }) => [st.row, pressed && st.pressed]}
            >
              <View style={st.text}>
                <Text numberOfLines={1}>{zone.replace(/_/g, " ")}</Text>
                {zone === own ? (
                  <Text variant="caption" tone="muted">
                    This phone&apos;s timezone
                  </Text>
                ) : null}
              </View>
              {on ? <Icon name="check" size={20} /> : null}
            </Pressable>
          );
        }}
        ListFooterComponent={
          hits.length > TIMEZONE_ROWS ? (
            <Text variant="caption" tone="muted" style={st.more}>
              Search to see the rest.
            </Text>
          ) : null
        }
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  sheet: { height: "100%" },
  search: { paddingHorizontal: space[4], paddingVertical: space[2], gap: space[1] },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: TOUCH + 4, paddingHorizontal: space[4], paddingVertical: space[2] },
  pressed: { backgroundColor: c.muted },
  text: { flex: 1, minWidth: 0 },
  more: { padding: space[4], textAlign: "center" },
}));
