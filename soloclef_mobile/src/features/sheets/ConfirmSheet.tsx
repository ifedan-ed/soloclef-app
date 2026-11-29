// A confirmation inside a sheet, never a system alert (plan §3.6): what will
// happen, the one button that does it (red, with the delete haptic, when it
// destroys something), and Cancel. The choice runs once the sheet has gone
// (close's `after`), so anything it opens next (a toast, another sheet) never
// collides with it. A confirmation whose action should run on the sheet,
// busy and keeping its error, is ActionConfirmSheet ("confirm-action").
// (One sheet for the account and settings screens' confirmations: `message`
// and `body` are the same line.) `onCancel` runs when the sheet goes without
// the button being pressed: Cancel, the close button, a swipe or the back
// button.
import { useEffect, useRef } from "react";
import { View } from "react-native";

import { Button } from "../../ui/Button";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";

export type ConfirmProps = {
  title: string;
  /** What will happen. */
  message?: string;
  /** The same as `message` (the settings screens' name for it). */
  body?: string;
  /** The button's words, in the imperative: "Delete prompt", "Reset memory". */
  confirmLabel: string;
  destructive?: boolean;
  /** A testID prefix for this confirm's controls ("confirm" by default), so a test can find them. */
  testID?: string;
  onConfirm: () => void | Promise<void>;
  /** Runs once if the sheet goes without the button pressed (Cancel, close, swipe). */
  onCancel?: () => void;
};

export function ConfirmSheet({ props, close }: SheetContentProps<ConfirmProps>) {
  const st = useStyles();
  const testID = props.testID ?? "confirm";
  const text = props.message ?? props.body;
  const confirmed = useRef(false);
  // A sheet's props are fixed for its life (the queue's request).
  const onCancel = useRef(props.onCancel);
  // The sheet's content goes when the sheet has gone, however it was closed.
  useEffect(
    () => () => {
      if (!confirmed.current) onCancel.current?.();
    },
    [],
  );
  return (
    <View>
      <SheetHeader title={props.title} onClose={() => close()} testID={testID} />
      <View style={st.body}>
        {text ? <Text>{text}</Text> : null}
        <Button
          label={props.confirmLabel}
          kind={props.destructive ? "destructive" : "primary"}
          feelAs={props.destructive ? "delete" : "approve"}
          onPress={() => {
            confirmed.current = true;
            close(() => void props.onConfirm());
          }}
          testID={`${testID}-confirm`}
        />
        <Button label="Cancel" kind="ghost" onPress={() => close()} testID={`${testID}-cancel`} />
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: space[4], gap: space[3] },
}));
