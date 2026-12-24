// More → Not saved: every change the server refused for good (or that would
// have replaced an edit made elsewhere), with why, its text to copy, and
// Dismiss. Nothing typed on this phone leaves without the person knowing.
import * as Clipboard from "expo-clipboard";
import { ScrollView, View } from "react-native";

import { YOUR_SERVER } from "../../lib/appName/appName";
import { dismissRefused } from "../../lib/outbox/outbox";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { useToast } from "../../ui/Toast";
import { useRefused } from "./useRefused";

export function NotSavedScreen() {
  const st = useStyles();
  const toast = useToast();
  const list = useRefused();
  return (
    <Screen edges={["top", "left", "right", "bottom"]} testID="screen-not-saved">
      <Header title="Not saved" subtitle={list.length ? `${list.length} change${list.length === 1 ? "" : "s"}` : undefined} testID="not-saved-header" />
      <ScrollView contentContainerStyle={st.body}>
        {list.length === 0 ? (
          <Text tone="muted" testID="not-saved-empty">
            Everything made on this phone has reached {YOUR_SERVER}.
          </Text>
        ) : (
          list.map((r) => (
            <View key={r.id} style={st.card} testID={`not-saved-${r.id}`}>
              <Text variant="label">{r.what}</Text>
              <Text variant="small" tone="muted">
                {r.reason}
              </Text>
              {r.text ? (
                <Text variant="small" numberOfLines={6} selectable style={st.text}>
                  {r.text}
                </Text>
              ) : null}
              <View style={st.actions}>
                {r.text ? (
                  <Button small kind="outline" icon="copy" label="Copy the text" onPress={() => void Clipboard.setStringAsync(r.text ?? "").then(() => toast("Copied"), () => toast("Could not copy", { error: true }))} testID={`not-saved-copy-${r.id}`} />
                ) : null}
                <Button small kind="ghost" label="Dismiss" onPress={() => void dismissRefused(r.id)} testID={`not-saved-dismiss-${r.id}`} />
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[3] },
  card: { borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space[3], gap: space[2] },
  text: { backgroundColor: c.muted, borderRadius: radius.sm, padding: space[2] },
  actions: { flexDirection: "row", gap: space[2], flexWrap: "wrap" },
}));
