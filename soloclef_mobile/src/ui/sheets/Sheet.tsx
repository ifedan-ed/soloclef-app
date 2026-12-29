// A panel that slides up over the screen (PedsHub Tools' Sheet): a backdrop
// that closes it, a grabber, the room for the keyboard, and onDismiss passed
// through so the queue (sheetQueue.ts) knows when it has gone. Drawn only by
// SheetHost: screens ask the queue for a sheet, never mount one themselves.
//
// The room for the keyboard is React Native's KeyboardAvoidingView
// (ui/KeyboardRoom.tsx) directly in the modal, whose top is the window's
// (statusBarTranslucent). The panel keeps PANEL_BOTTOM below its contents
// plus the phone's bottom edge (the home indicator); with the keyboard up
// that edge is under the keyboard, so the room's offset lets the edge's part
// go down behind it (a negative offset, as PedsHub Tools' Sheet) and a field
// still sits PANEL_BOTTOM above the keyboard. Both numbers are the same
// inset, read once here. Its contents keep clear of the sides too: a closed
// iPhone Duo has its clock in a strip down the right.
import type { ReactNode } from "react";
import { Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "../IconButton";
import { KeyboardRoom } from "../KeyboardRoom";
import { Text } from "../Text";
import { makeStyles, useTheme } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";

export function Sheet({ open, onClose, onDismiss, tall, children, testID }: {
  open: boolean;
  onClose: () => void;
  onDismiss: () => void;
  tall?: boolean;
  children: ReactNode;
  testID?: string;
}) {
  const st = useStyles();
  const { colors } = useTheme();
  const { bottom, left, right } = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} onDismiss={onDismiss} statusBarTranslucent navigationBarTranslucent>
      <KeyboardRoom offset={-bottom}>
        <Pressable style={[st.backdrop, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" testID="sheet-backdrop" />
        <View style={[st.panel, tall && st.tall, { paddingBottom: PANEL_BOTTOM + bottom, paddingLeft: left, paddingRight: right }]} testID={testID} accessibilityViewIsModal>
          <View style={st.grabber} />
          {children}
        </View>
      </KeyboardRoom>
    </Modal>
  );
}

/** Space under a sheet's last row, above the phone's bottom edge, and above the keyboard while it is up: 14 pt. */
const PANEL_BOTTOM = 14;

/** A sheet's (or a sheet page's) title row: Back on a second page, the title, Close. */
export function SheetHeader({ title, onClose, onBack, testID }: { title: string; onClose: () => void; onBack?: () => void; testID: string }) {
  const st = useStyles();
  return (
    <View style={st.head}>
      {onBack ? <IconButton icon="back" label="Back" onPress={onBack} testID={`${testID}-back`} /> : <View style={st.spacer} />}
      <Text variant="subheading" accessibilityRole="header" numberOfLines={1} style={st.title} testID={`${testID}-title`}>
        {title}
      </Text>
      <IconButton icon="close" label={`Close ${title}`} onPress={onClose} testID={`${testID}-close`} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1 },
  panel: { backgroundColor: c.card, borderTopLeftRadius: radius.lg + 4, borderTopRightRadius: radius.lg + 4, maxHeight: "92%" },
  tall: { height: "88%" },
  grabber: { alignSelf: "center", width: 36, height: 5, borderRadius: 3, backgroundColor: c.grabber, marginTop: space[2], marginBottom: space[1] },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: space[1], paddingBottom: space[1], borderBottomWidth: 1, borderBottomColor: c.border },
  spacer: { width: 44 },
  title: { flex: 1, textAlign: "center" },
}));
