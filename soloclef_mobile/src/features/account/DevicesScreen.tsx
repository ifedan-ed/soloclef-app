// More → You → Signed-in devices (B3, GET /auth/devices): every device the
// account is signed in on, this phone marked by the session family its
// sign-in returned, and Sign out for any other one (confirmed on a sheet).
// This phone's own row leads to the Sign-out sheet.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ScrollView, View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { api, backend } from "../../lib/api/instance";
import { accountKey } from "../../lib/api/queryKeys";
import { useLocale } from "../../lib/i18n/locale";
import { Badge } from "../../ui/Card";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { Icon } from "../../ui/Icon";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles, useTheme } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { useColumn } from "../../ui/layout/useWide";
import { openSheet } from "../sheets/catalog";
import { useMe } from "../settings/account";
import { deviceDetail, deviceName, type Device } from "./devices";

export function DevicesScreen() {
  const st = useStyles();
  const column = useColumn();
  const toast = useToast();
  const locale = useLocale();
  const { colors } = useTheme();
  const me = useMe();
  const accountId = me.data?.id;
  const queryClient = useQueryClient();
  const key = accountKey(accountId ?? "-", "devices");
  // Which row is this phone: the family the sign-in (or the latest refresh) named,
  // read after the list's request, which may have been the one to refresh.
  const devices = useQuery({
    queryKey: key,
    queryFn: async () => ({ list: await backend.get("/auth/devices"), mine: await api.sessionId() }),
    enabled: !!accountId,
    meta: { noPersist: true },
  });
  const mine = devices.data?.mine ?? null;
  const signOutDevice = useMutation({
    mutationFn: (sessionId: string) => backend.delete("/auth/devices/{session_id}", { session_id: sessionId }),
    onSuccess: () => {
      toast("Device signed out");
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast(errorMessage(e, "Couldn't sign that device out. Try again."), { error: true }),
  });
  const waiting = useDelayedFlag(devices.isPending);
  const list = devices.data?.list ?? [];

  const signOut = (d: Device) => {
    if (d.session_id === mine) {
      openSheet("sign-out");
      return;
    }
    openSheet("confirm", {
      title: "Sign this device out?",
      message: `${deviceName(d)} will have to sign in again. Nothing on it is deleted until it does.`,
      confirmLabel: "Sign out this device",
      destructive: true,
      testID: `device-${d.session_id}-sign-out`,
      onConfirm: () => signOutDevice.mutate(d.session_id),
    });
  };

  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-you-devices">
      <Header title="Signed-in devices" />
      <ScrollView contentContainerStyle={[st.body, column]}>
        <Text variant="small" tone="muted">
          Everywhere your account is signed in. A phone stays signed in while you use it, and signs out after six months without being opened. A browser stays signed in while it is used.
        </Text>
        {devices.error ? (
          <View style={st.block}>
            <Text tone="danger" accessibilityRole="alert" testID="devices-error">
              {errorMessage(devices.error, "Couldn't load your devices.")}
            </Text>
            <Button label="Try again" kind="secondary" icon="refresh" onPress={() => void devices.refetch()} testID="devices-retry" />
          </View>
        ) : waiting ? (
          <Text tone="muted" testID="devices-loading">
            Loading…
          </Text>
        ) : (
          list.map((d) => {
            const current = d.session_id === mine;
            return (
              <View key={d.session_id} style={[st.card, current && { borderColor: colors.fg }]} testID={`device-${d.session_id}`} accessibilityLabel={`${deviceName(d)}${current ? ", this phone" : ""}. ${deviceDetail(d, locale)}`}>
                <Icon name={d.kind === "app" ? "phone" : "globe"} size={22} color={colors.mutedFg} />
                <View style={st.text}>
                  <View style={st.titleRow}>
                    <Text variant="label" numberOfLines={1} style={st.title}>
                      {deviceName(d)}
                    </Text>
                    {current ? <Badge label="This phone" tone="brand" testID={`device-${d.session_id}-current`} /> : null}
                  </View>
                  <Text variant="caption" tone="muted">
                    {deviceDetail(d, locale)}
                  </Text>
                </View>
                <Button label="Sign out" kind="outline" small onPress={() => signOut(d)} testID={`device-${d.session_id}-sign-out-open`} />
              </View>
            );
          })
        )}
        <Button label="Sign out everywhere…" kind="ghost" small onPress={() => openSheet("sign-out")} testID="devices-sign-out-everywhere" />
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
  block: { gap: space[3] },
  card: { flexDirection: "row", alignItems: "center", gap: space[3], borderWidth: 1, borderColor: c.border, borderRadius: radius.md, backgroundColor: c.card, padding: space[3] },
  text: { flex: 1, minWidth: 0, gap: 2 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space[2], flexWrap: "wrap" },
  title: { flexShrink: 1 },
}));
