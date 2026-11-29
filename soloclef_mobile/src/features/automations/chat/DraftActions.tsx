// A pending draft's two buttons, Create automation and Discard, for the
// editable form and the read-only summary alike. One press at a time: both
// are off while either is on its way, and Create is off while `blocked`
// says why (read out as its hint, and shown above the buttons by the form).
import { View } from "react-native";

import { Button } from "../../../ui/Button";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import type { DraftBusy } from "./useAutomationDraft";

export function DraftActions({ busy, blocked, onCreate, onDiscard, testID }: { busy: DraftBusy; blocked: string | null; onCreate: () => void; onDiscard: () => void; testID: string }) {
  const st = useStyles();
  return (
    <View style={st.row}>
      <Button small label="Create automation" icon="check" feelAs="approve" busy={busy === "create"} disabled={busy !== null || blocked !== null} accessibilityHint={blocked ?? undefined} onPress={onCreate} testID={`${testID}-create`} />
      <Button small kind="ghost" label="Discard" feelAs="delete" busy={busy === "discard"} disabled={busy !== null} onPress={onDiscard} testID={`${testID}-discard`} />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
}));
