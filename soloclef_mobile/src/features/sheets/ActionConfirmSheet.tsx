// A question that needs a yes before something happens ("Delete this
// automation?"), asked on a sheet with Cancel and the action: never a
// system alert (plan §3.6). The action's button is red when it destroys
// something; the action runs on the sheet, busy while it does, and `onDone`
// once the sheet has gone. A failure keeps the sheet up with the server's
// sentence, so the person can try again or leave. Opened as
// "confirm-action" (the automations' confirmations); "confirm"
// (ConfirmSheet.tsx) runs its action after the sheet has gone instead.
import { useState } from "react";
import { View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { Button } from "../../ui/Button";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";

export type ActionConfirmProps = {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** The words shown while it runs ("Deleting…"). */
  busyLabel?: string;
  /** Runs on the sheet; a rejection shows its sentence and keeps the sheet. */
  onConfirm: () => Promise<void> | void;
  /** After a success, once the sheet has gone. */
  onDone?: () => void;
  fallbackError?: string;
  testID?: string;
};

export function ActionConfirmSheet({ props, close }: SheetContentProps<ActionConfirmProps>) {
  const st = useStyles();
  const testID = props.testID ?? "confirm";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await props.onConfirm();
      close(props.onDone);
    } catch (e) {
      setError(errorMessage(e, props.fallbackError ?? "That didn't work. Try again."));
      setBusy(false);
    }
  };
  return (
    <View>
      <SheetHeader title={props.title} onClose={() => close()} testID={testID} />
      <View style={st.body}>
        {props.message ? <Text tone="muted">{props.message}</Text> : null}
        {error ? (
          <Text tone="danger" accessibilityRole="alert" testID={`${testID}-error`}>
            {error}
          </Text>
        ) : null}
        <View style={st.row}>
          <Button label={props.cancelLabel ?? "Cancel"} kind="secondary" disabled={busy} onPress={() => close()} style={st.grow} testID={`${testID}-cancel`} />
          <Button
            label={busy && props.busyLabel ? props.busyLabel : props.confirmLabel}
            kind={props.destructive ? "destructive" : "primary"}
            feelAs={props.destructive ? "delete" : "approve"}
            busy={busy}
            onPress={() => void confirm()}
            style={st.grow}
            testID={`${testID}-ok`}
          />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  body: { padding: space[4], gap: space[3] },
  row: { flexDirection: "row", gap: space[2], paddingTop: space[1] },
  grow: { flex: 1 },
}));
