// A value to copy (an API key, a client id, a server address): its label,
// the value in monospace, Copy, and for a secret Show and Hide (hidden as
// dots until shown). Copying confirms with a toast, which screen readers
// hear once. What blocks screen capture while a secret shows is the
// screen's own (ui/useNoScreenCapture.ts).
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { View } from "react-native";

import { IconButton } from "./IconButton";
import { Text } from "./Text";
import { useToast } from "./Toast";
import { makeStyles } from "./theme/ThemeProvider";
import { radius, space } from "./theme/tokens";

/** How a hidden secret is drawn. */
export const HIDDEN = "•".repeat(16);

export function CopyField({ label, value, secret, testID }: { label: string; value: string; secret?: boolean; testID: string }) {
  const st = useStyles();
  const toast = useToast();
  const [shown, setShown] = useState(!secret);
  const copy = async () => {
    const ok = await Clipboard.setStringAsync(value).catch(() => false);
    toast(ok ? `${label} copied` : `Couldn't copy the ${label.toLowerCase()}`, { error: !ok });
  };
  return (
    <View style={st.row} testID={testID}>
      <View style={st.text}>
        <Text variant="caption" tone="muted">
          {label}
        </Text>
        <Text style={st.value} numberOfLines={shown ? 3 : 1} selectable={shown} accessibilityLabel={shown ? `${label}: ${value}` : `${label}, hidden`} testID={`${testID}-value`}>
          {shown ? value : HIDDEN}
        </Text>
      </View>
      {secret ? <IconButton icon={shown ? "eyeOff" : "eye"} label={shown ? `Hide ${label}` : `Show ${label}`} onPress={() => setShown((s) => !s)} testID={`${testID}-toggle`} /> : null}
      <IconButton icon="copy" label={`Copy ${label}`} onPress={() => void copy()} testID={`${testID}-copy`} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: space[1], borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingLeft: space[3], paddingRight: space[1], minHeight: 56, backgroundColor: c.card },
  text: { flex: 1, minWidth: 0, gap: 2, paddingVertical: space[2] },
  value: { fontFamily: "monospace", fontSize: 13, lineHeight: 18 },
}));
