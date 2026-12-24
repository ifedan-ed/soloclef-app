// The … menu of a memory page: Copy the memory, and Reset the memory,
// confirmed on a page of the same sheet (plan §3.6: no system alerts). Reset
// is one request (POST …/memory/reset), never queued; offline the row is off
// and says so. The page gets the memory the server answers with.
import * as Clipboard from "expo-clipboard";
import { View } from "react-native";

import { failureText } from "../../lib/api/errors";
import { APP_NAME } from "../../lib/appName/appName";
import { useOnline } from "../../lib/net/net";
import { Button } from "../../ui/Button";
import { ListRow } from "../../ui/ListRow";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { useSheetPages } from "../../ui/sheets/SheetPages";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { MEMORY_TITLE, resetMemory, type Memory } from "./memoryApi";

export type MemoryMenuProps = {
  /** The text on the page now (edited or not), for Copy. */
  text: string;
  /** The memory after a reset: the page shows it. */
  onReplaced: (memory: Memory) => void;
};

type Page = "menu" | "reset";

export function MemoryMenuSheet({ props, close }: SheetContentProps<MemoryMenuProps>) {
  const { text, onReplaced } = props;
  const st = useStyles();
  const toast = useToast();
  const online = useOnline();
  const pages = useSheetPages<Page>("menu");
  const title = MEMORY_TITLE;

  if (pages.page === "reset") {
    return (
      <View>
        <SheetHeader title="Reset the memory" onBack={pages.back} onClose={() => close()} testID="memory-menu-reset" />
        <View style={st.confirm} accessibilityRole="alert">
          <Text>Everything {APP_NAME} remembers about you is cleared. This can&apos;t be undone.</Text>
          <View style={st.actions}>
            <Button kind="outline" label="Cancel" onPress={pages.back} testID="memory-menu-reset-cancel" />
            <Button
              kind="destructive"
              label="Reset"
              feelAs="delete"
              disabled={!online}
              onPress={() =>
                void resetMemory().then(
                  (memory) => {
                    onReplaced(memory);
                    toast("The memory was reset");
                    close();
                  },
                  (e) => toast(failureText(e, "Couldn't reset the memory."), { error: true }),
                )
              }
              testID="memory-menu-reset-confirm"
            />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View>
      <SheetHeader title={title} onClose={() => close()} testID="memory-menu" />
      <ListRow
        icon="copy"
        label="Copy the memory"
        detail={text ? undefined : "It is empty"}
        chevron={false}
        onPress={() =>
          Clipboard.setStringAsync(text).then(
            () => close(() => toast("The memory is copied")),
            () => toast("Could not copy", { error: true }),
          )
        }
        testID="memory-menu-copy"
      />
      <ListRow icon="reset" label="Reset the memory" detail={online ? "Clears it; confirmed first" : "No connection"} danger disabled={!online} chevron={false} onPress={() => pages.push("reset")} testID="memory-menu-reset-open" />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  confirm: { padding: space[4], gap: space[4] },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: space[2] },
}));
