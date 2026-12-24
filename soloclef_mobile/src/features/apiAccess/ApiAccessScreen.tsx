// More → API access (plan §2.9; the web's Settings → API Access): the
// account's API and agent access switch (off for a new account; while it is
// off no API key may act for the account, even a valid one: internal/
// principal's gate; agents connect with a key, so this covers them too), then
// the personal API keys, each with what it may do (keyScopes.ts), made in a
// sheet that shows the new key once, with screen capture blocked, and
// deleted after a confirmation on a sheet.
import { ScrollView, View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { YOUR_SERVER } from "../../lib/appName/appName";
import { formatDate, formatDateTime } from "../../lib/format/dates";
import { useLocale } from "../../lib/i18n/locale";
import { Badge } from "../../ui/Card";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { useDelayedFlag } from "../../ui/useDelayedFlag";
import { useColumn } from "../../ui/layout/useWide";
import { openSheet } from "../sheets/catalog";
import { SwitchRow } from "../../ui/SwitchRow";
import { useMe } from "../settings/account";
import { settingsApi } from "../settings/api";
import { useAccountSettings } from "../settings/queries";
import { useAction } from "../settings/useAction";
import { scopeSummary } from "./keyScopes";
import { patExpired, usePatMutations, usePats, type Pat } from "./patQueries";

export function ApiAccessScreen() {
  const st = useStyles();
  const column = useColumn();
  const me = useMe();
  const accountId = me.data?.id;
  const settings = useAccountSettings();
  const access = useAction((on: boolean) => settingsApi.updateSettings({ api_access_enabled: on }), {
    done: (_r, on) => (on ? "API and agent access is on" : "API and agent access is off"),
    failed: "Could not change API access",
    refresh: [["settings"]],
  });
  const pats = usePats(accountId);
  const waiting = useDelayedFlag(pats.isPending);
  const keys = pats.data ?? [];
  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-you-api-access">
      <Header title="API access" />
      <ScrollView contentContainerStyle={[st.body, column]}>
        {settings.data ? (
          <SwitchRow
            label="API and agent access"
            detail="Your API keys work, within their access, while this is on."
            value={settings.data.api_access_enabled}
            disabled={access.busy}
            onChange={(on) => void access.run(on)}
            testID="api-access-switch"
          />
        ) : settings.error ? (
          <View style={st.block}>
            <Text tone="danger" accessibilityRole="alert" testID="api-access-error">
              {errorMessage(settings.error, "Could not load this setting.")}
            </Text>
            <Button label="Try again" kind="secondary" icon="refresh" onPress={() => void settings.refetch()} testID="api-access-retry" />
          </View>
        ) : null}
        <Text variant="small" tone="muted">
          API keys let extensions, coding agents and other apps connect to {YOUR_SERVER} as you. Expired keys stay listed until you delete them.
        </Text>
        <View style={st.sectionHead}>
          <Text variant="subheading" accessibilityRole="header">
            API keys
          </Text>
          <Button label="Create API key" small onPress={() => openSheet("create-key")} testID="keys-create" />
        </View>
        {pats.error ? (
          <View style={st.block}>
            <Text tone="danger" accessibilityRole="alert" testID="keys-error">
              {errorMessage(pats.error, "Couldn't load your API keys.")}
            </Text>
            <Button label="Try again" kind="secondary" icon="refresh" onPress={() => void pats.refetch()} testID="keys-retry" />
          </View>
        ) : pats.data && keys.length === 0 ? (
          <Text variant="small" tone="muted" style={st.center} testID="keys-empty">
            No API keys yet.
          </Text>
        ) : waiting ? (
          <Text tone="muted" testID="keys-loading">
            Loading…
          </Text>
        ) : (
          keys.map((pat) => <KeyRow key={pat.id} pat={pat} accountId={accountId} />)
        )}
      </ScrollView>
    </Screen>
  );
}

function KeyRow({ pat, accountId }: { pat: Pat; accountId: string | undefined }) {
  const st = useStyles();
  const toast = useToast();
  const locale = useLocale();
  const { remove } = usePatMutations(accountId);
  const expired = patExpired(pat);
  const scope = scopeSummary(pat.access, pat.tools);
  const erase = () =>
    openSheet("confirm", {
      title: "Delete API key?",
      message: `${pat.label} will be permanently removed. Anything using it stops working. This cannot be undone.`,
      confirmLabel: "Delete API key",
      destructive: true,
      testID: `key-${pat.id}-delete`,
      onConfirm: () => remove.mutate(pat.id, { onSuccess: () => toast("API key deleted"), onError: (e) => toast(errorMessage(e, "Couldn't delete the API key. Try again."), { error: true }) }),
    });
  return (
    <View style={st.card} testID={`key-${pat.id}`} accessibilityLabel={`${pat.label}${expired ? ", expired" : ""}, ${pat.prefix}, ${scope}, expires ${pat.expires_at ? formatDate(pat.expires_at, locale) : "never"}, last used ${pat.last_used_at ? formatDateTime(pat.last_used_at, locale) : "never"}`}>
      <View style={st.cardText}>
        <View style={st.titleRow}>
          <Text variant="label" numberOfLines={1} style={st.title}>
            {pat.label}
          </Text>
          {expired ? <Badge label="Expired" testID={`key-${pat.id}-expired`} /> : null}
        </View>
        <Text variant="caption" tone="muted" style={st.mono}>
          {pat.prefix}…
        </Text>
        <Text variant="caption" tone="muted" testID={`key-${pat.id}-scope`}>
          {scope}
        </Text>
        <Text variant="caption" tone="muted">
          Expires: {pat.expires_at ? formatDate(pat.expires_at, locale) : "Never"} · Last used: {pat.last_used_at ? formatDateTime(pat.last_used_at, locale) : "Never"}
        </Text>
      </View>
      <IconButton icon="delete" label={`Delete API key ${pat.label}`} onPress={erase} disabled={remove.isPending} testID={`key-${pat.id}-delete-open`} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[3], paddingBottom: space[8] },
  block: { gap: space[3] },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  center: { textAlign: "center", paddingVertical: space[4] },
  card: { flexDirection: "row", alignItems: "center", gap: space[2], borderWidth: 1, borderColor: c.border, borderRadius: radius.md, backgroundColor: c.card, padding: space[3] },
  cardText: { flex: 1, minWidth: 0, gap: 2 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  title: { flexShrink: 1 },
  mono: { fontFamily: "monospace" },
}));
