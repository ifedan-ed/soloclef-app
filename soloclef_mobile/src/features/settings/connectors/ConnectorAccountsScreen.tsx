// One connector type's connections (the web's connector-accounts-list-view.tsx):
// opened from a "Your connectors" row with several connections. Each is the
// account's own, with its Enabled switch and Manage.
import { router } from "expo-router";
import { View } from "react-native";

import { relativeDate } from "../../../lib/format/dates";
import { Button } from "../../../ui/Button";
import { Card, CardActions } from "../../../ui/Card";
import { Icon } from "../../../ui/Icon";
import { Empty } from "../../../ui/Problem";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import type { ConnectorRow } from "../api";
import { useConnectors } from "../queries";
import { connectorDisplayName, connectorTitle, connectsNothing, isEnabled, showsIndexedLine } from "../rules";
import { SettingsPage } from "../SettingsPage";
import { EnabledSwitch } from "./ConnectorSettings";
import { connectorHref, CONNECTOR_ICON, CONNECTOR_PAGE } from "./connectorPages";

export function ConnectorAccountsScreen({ type }: { type: string }) {
  const connectors = useConnectors();
  const title = connectorTitle(type);
  const list = (connectors.data ?? []).filter((c) => c.connector_type === type && !connectsNothing(c));
  return (
    <SettingsPage
      title={title}
      testID="screen-connector-accounts"
      error={connectors.error}
      onRetry={() => void connectors.refetch()}
      loading={connectors.isPending && !connectors.data}
      onRefresh={() => connectors.refetch()}
      fallback="Failed to load connectors"
    >
      <Text variant="small" tone="muted">
        Switch a connection off to leave it out of your chats, automations and sources without disconnecting it.
      </Text>
      {list.length ? list.map((c) => <AccountCard key={c.id} connector={c} />) : <Empty testID="connector-accounts-empty">{`No ${title} accounts`}</Empty>}
    </SettingsPage>
  );
}

function AccountCard({ connector }: { connector: ConnectorRow }) {
  const st = useStyles();
  const { colors } = useTheme();
  const page = CONNECTOR_PAGE[connector.connector_type];
  const name = connectorDisplayName(connector.name);
  const authExpired = connector.config?.auth_expired === true;
  return (
    <Card testID={`connector-account-${connector.id}`}>
      <View style={st.row}>
        <View style={[st.icon, { backgroundColor: colors.muted }]}>
          <Icon name={CONNECTOR_ICON[connector.connector_type] ?? "connector"} size={20} />
        </View>
        <View style={st.text}>
          <Text variant="label" numberOfLines={1}>
            {name}
          </Text>
          {showsIndexedLine(connector) ? (
            <Text variant="caption" tone="muted">
              {connector.last_indexed_at ? `Last indexed: ${relativeDate(connector.last_indexed_at)}` : "Never indexed"}
            </Text>
          ) : null}
        </View>
      </View>
      {authExpired ? (
        <Text variant="caption" tone="warning" accessibilityRole="alert" testID={`connector-account-${connector.id}-expired`}>
          This connection needs renewing. Reconnect it on its page.
        </Text>
      ) : null}
      <EnabledSwitch connectorId={connector.id} name={name} enabled={isEnabled(connector)} testID={`connector-account-${connector.id}-enabled`} />
      {page ? (
        <CardActions>
          <Button small kind="outline" icon="settings" label="Manage" onPress={() => router.push(connectorHref(page))} testID={`connector-account-${connector.id}-manage`} />
        </CardActions>
      ) : null}
    </Card>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  icon: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0, gap: 2 },
}));
