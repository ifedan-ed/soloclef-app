// Delete account (the web's DeleteAccountDialog): what it costs, DELETE typed
// to confirm, then DELETE /users/me. The server locks the account out at once
// and erases it in the background; the app then runs the sign-out cleanups
// (nothing left to revoke: the server revoked every token) and lands on
// sign-in saying the account is gone.
import { useState } from "react";
import { TextInput, View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { backend } from "../../lib/api/instance";
import { Button } from "../../ui/Button";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { MAX_FONT_SCALE, radius, space, type } from "../../ui/theme/tokens";
import { useSession } from "../auth/session";

/** Not translated: the label asks for this exact word (the web's rule). */
export const CONFIRMATION_WORD = "DELETE";

export function DeleteAccountSheet({ close }: SheetContentProps) {
  const st = useStyles();
  const { colors, scheme } = useTheme();
  const toast = useToast();
  const { accountDeleted } = useSession();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);

  const erase = async () => {
    setBusy(true);
    try {
      await backend.delete("/users/me");
    } catch (e) {
      setBusy(false);
      toast(errorMessage(e, "Could not delete your account"), { error: true });
      return;
    }
    close(() => void accountDeleted());
  };

  return (
    <View>
      <SheetHeader title="Delete your account?" onClose={() => close()} testID="delete-account" />
      <View style={st.body}>
        <Text>
          Your account is deleted, with its notebooks, chats, documents, notes, connectors and API keys. Public links you made stop working. This cannot be undone.
        </Text>
        <Text variant="label">Type {CONFIRMATION_WORD} to confirm</Text>
        <TextInput
          testID="delete-account-word"
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          keyboardAppearance={scheme}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          accessibilityLabel={`Type ${CONFIRMATION_WORD} to confirm`}
          style={[st.input, { color: colors.fg, borderColor: colors.input, backgroundColor: colors.bg }]}
        />
        <Button label="Delete my account" kind="destructive" feelAs="delete" disabled={typed !== CONFIRMATION_WORD} busy={busy} onPress={() => void erase()} testID="delete-account-confirm" />
        <Button label="Cancel" kind="ghost" disabled={busy} onPress={() => close()} testID="delete-account-cancel" />
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: space[4], gap: space[3] },
  input: { ...type.body, minHeight: 48, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space[3] },
}));
