// "Reset flashcard progress?" (the web's flashcard-actions.tsx), confirmed
// in a sheet rather than a system alert (the one-modal rule): Reset clears
// every "Needs review" and "Got it" mark for the deck, once this sheet has
// gone. The order of the cards stays as it is.
import { View } from "react-native";

import { WORDS } from "../../lib/studio/labels";
import { Button } from "../../ui/Button";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { Text } from "../../ui/Text";
import { space } from "../../ui/theme/tokens";

export function ResetFlashcardsSheet({ props, close }: SheetContentProps<{ onConfirm: () => void }>) {
  return (
    <View>
      <SheetHeader title={WORDS.reset_title} onClose={() => close()} testID="flashcards-reset" />
      <View style={{ padding: space[4], gap: space[3] }}>
        <Text>{WORDS.reset_body}</Text>
        <View style={{ flexDirection: "row", gap: space[2] }}>
          <Button kind="ghost" label={WORDS.reset_cancel} onPress={() => close()} testID="flashcards-reset-cancel" style={{ flex: 1 }} />
          <Button kind="destructive" feelAs="delete" label={WORDS.reset_confirm} onPress={() => close(props.onConfirm)} testID="flashcards-reset-confirm" style={{ flex: 1 }} />
        </View>
      </View>
    </View>
  );
}
