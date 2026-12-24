// More → Notifications (plan §6): whether this phone may show them, with
// Allow notifications (the app itself only asks after the first answer or
// output, never at launch) or Open Settings once refused; and a switch per
// kind, kept on the server (every kind on until turned off). The lock-screen
// line is always generic: never an answer's text or a notebook's title
// (backend app/push/message.py). How that works is written in docs/push.md,
// not on this page (the owner's rule: no explaining in the user's view).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, ScrollView, Switch, View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { calls } from "../../lib/api/instance";
import type { PushPreferences } from "../../lib/api/models";
import { accountKey } from "../../lib/api/queryKeys";
import { APP_NAME } from "../../lib/appName/appName";
import { askPushPermission, pushStatus, type PushStatus } from "../../lib/push/permission";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { Icon } from "../../ui/Icon";
import { ListSection } from "../../ui/ListRow";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, space, TOUCH } from "../../ui/theme/tokens";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { useWide } from "../../ui/useWide";
import { useAccountScope } from "./account";

export const preferencesKey = (accountId: string | undefined) => accountKey(accountId ?? "-", "push-preferences");

const STATUS_LINE: Record<PushStatus, string> = {
  granted: `This phone shows ${APP_NAME}'s notifications.`,
  denied: `Notifications are off for ${APP_NAME} in the phone's Settings.`,
  undetermined: "Notifications are not on for this phone yet.",
  unavailable: "Push notifications need the phone app.",
};

export function NotificationsScreen() {
  const st = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const client = useQueryClient();
  const { accountId } = useAccountScope();
  const wide = useWide();
  const [status, setStatus] = useState<PushStatus | null>(null);
  const refreshStatus = useCallback(() => {
    pushStatus().then(setStatus);
  }, []);
  useEffect(() => {
    refreshStatus();
    // Back from the phone's Settings: read the permission again.
    const sub = AppState.addEventListener("change", (s) => s === "active" && refreshStatus());
    return () => sub.remove();
  }, [refreshStatus]);

  const prefs = useQuery({ queryKey: preferencesKey(accountId), queryFn: () => calls.pushPreferences(), enabled: !!accountId });
  const change = useMutation({
    mutationFn: (choices: Record<string, boolean>) => calls.setPushPreferences(choices),
    onMutate: async (choices) => {
      await client.cancelQueries({ queryKey: preferencesKey(accountId) });
      const before = client.getQueryData<PushPreferences>(preferencesKey(accountId));
      client.setQueryData<PushPreferences>(preferencesKey(accountId), (p) => (p ? { ...p, choices: { ...p.choices, ...choices } } : p));
      return { before };
    },
    onError: (e, _choices, ctx) => {
      if (ctx?.before) client.setQueryData(preferencesKey(accountId), ctx.before);
      toast(errorMessage(e, "Couldn't save that. Try again."), { error: true });
    },
    onSuccess: (saved) => client.setQueryData(preferencesKey(accountId), saved),
  });
  const slow = useDelayedFlag(prefs.isPending);

  const ask = async () => {
    const next = await askPushPermission();
    setStatus(next);
    if (next === "denied") toast("Notifications stay off until you allow them in Settings.");
  };

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-you-notifications">
      <Header title="Notifications" />
      <ScrollView contentContainerStyle={[st.body, wide && st.wide]}>
        <ListSection title="This phone">
          <View style={st.status} testID="notifications-status" accessibilityLiveRegion="polite">
            <Icon name={status === "granted" ? "bell" : "bellOff"} size={20} color={status === "granted" ? colors.successText : colors.mutedFg} />
            <Text variant="small" tone="muted" style={st.statusText} testID="notifications-status-text">
              {status ? STATUS_LINE[status] : " "}
            </Text>
          </View>
          {status === "undetermined" ? (
            <View style={st.action}>
              <Button small label="Allow notifications" icon="bell" onPress={() => void ask()} testID="notifications-allow" />
            </View>
          ) : status === "denied" ? (
            <View style={st.action}>
              <Button small kind="secondary" label="Open Settings" icon="settings" onPress={() => void Linking.openSettings().catch(() => {})} testID="notifications-settings" />
            </View>
          ) : null}
        </ListSection>

        <ListSection title="Tell me when">
          {prefs.data ? (
            prefs.data.kinds.map((k) => {
              const on = prefs.data.choices[k.kind] !== false;
              return (
                <View key={k.kind} style={st.row} testID={`notifications-kind-${k.kind}`}>
                  <View style={st.words}>
                    <Text>{k.label}</Text>
                    <Text variant="caption" tone="muted">
                      {k.description}
                    </Text>
                  </View>
                  <Switch
                    value={on}
                    onValueChange={(value) => change.mutate({ [k.kind]: value })}
                    accessibilityLabel={k.label}
                    accessibilityHint={k.description}
                    trackColor={{ true: colors.brand, false: colors.muted }}
                    thumbColor={colors.brandFg}
                    ios_backgroundColor={colors.muted}
                    testID={`notifications-kind-${k.kind}-switch`}
                  />
                </View>
              );
            })
          ) : prefs.error ? (
            <View style={st.row} testID="notifications-error">
              <Text tone="danger" style={st.words}>
                {errorMessage(prefs.error, "Couldn't load your choices.")}
              </Text>
              <Button small kind="secondary" icon="refresh" label="Retry" onPress={() => void prefs.refetch()} testID="notifications-retry" />
            </View>
          ) : slow ? (
            <Text tone="muted" style={st.row}>
              Loading…
            </Text>
          ) : null}
        </ListSection>
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  body: { paddingBottom: space[8] },
  // iPad: centred, as the Inbox is (ui/useWide.ts).
  wide: { maxWidth: 720, width: "100%", alignSelf: "center" },
  status: { flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: gutter, paddingVertical: space[3] },
  statusText: { flex: 1 },
  action: { paddingHorizontal: gutter, paddingBottom: space[3], flexDirection: "row" },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: TOUCH + 8, paddingHorizontal: gutter, paddingVertical: space[2] },
  words: { flex: 1, minWidth: 0 },
}));
