// Choose one of the account's notebooks, on a page of a sheet (the web's
// NotebookPickerDialog): a list of the notebooks offered, the one being
// acted on with its spinner, the rest off meanwhile. The caller says what
// happens then; the page stays if it fails, so it can be tried again.
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";

import type { Notebook } from "../../lib/api/models";
import { feel } from "../../ui/haptics";
import { Text } from "../../ui/Text";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { space, TOUCH } from "../../ui/theme/tokens";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { notebookIcon } from "../notebooks/home/homeSections";

export function NotebookPickerPage({ notebooks, loading, onPick, testID }: {
  notebooks: Notebook[];
  loading?: boolean;
  /** Resolves once the action is done (the sheet closes); rejects to stay. */
  onPick: (notebook: Notebook) => Promise<unknown>;
  testID: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const [pending, setPending] = useState<number | null>(null);
  const spinner = useDelayedFlag(pending !== null);
  const slow = useDelayedFlag(!!loading);
  const pick = async (notebook: Notebook) => {
    setPending(notebook.id);
    try {
      await onPick(notebook);
    } catch {
      // The caller says what went wrong; the page stays to try again.
    } finally {
      setPending(null);
    }
  };
  return (
    <ScrollView contentContainerStyle={st.list} testID={testID}>
      {notebooks.length === 0 ? (
        <Text tone="muted" style={st.none} testID={`${testID}-none`}>
          {loading ? (slow ? "Loading notebooks…" : "") : "There is no other notebook to choose."}
        </Text>
      ) : (
        notebooks.map((n) => (
          <Pressable
            key={n.id}
            testID={`${testID}-${n.id}`}
            accessibilityRole="button"
            accessibilityLabel={n.title || "Untitled notebook"}
            aria-disabled={pending !== null}
            aria-busy={pending === n.id}
            disabled={pending !== null}
            onPress={() => {
              feel("choice");
              void pick(n);
            }}
            style={({ pressed }) => [st.row, pressed && st.pressed, pending !== null && pending !== n.id && st.off]}
          >
            <Text style={st.emoji} accessibilityElementsHidden importantForAccessibility="no">
              {notebookIcon(n)}
            </Text>
            <View style={st.text}>
              <Text numberOfLines={1}>{n.title || "Untitled notebook"}</Text>
            </View>
            {pending === n.id && spinner ? <ActivityIndicator size="small" color={colors.mutedFg} testID={`${testID}-${n.id}-spinner`} /> : null}
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  list: { paddingVertical: space[2] },
  none: { paddingHorizontal: space[4], paddingVertical: space[4] },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: TOUCH + 8, paddingHorizontal: space[4] },
  pressed: { backgroundColor: c.muted },
  off: { opacity: 0.5 },
  emoji: { fontSize: 20, lineHeight: 26, width: 28, textAlign: "center" },
  text: { flex: 1, minWidth: 0 },
}));
