// Admin → Model connections (plan §2.9): the providers the account connected
// with its own key, each with its endpoint, how many models it offers, a
// switch and Delete; and the providers the server knows (connecting one,
// with its keys and model discovery, is done on the website). The server's
// own models come through its model proxy and are not a connection here.
// Administrators only, as on the web. The MCP allowed-hosts list is not
// here: the server has no such list (internal/searchconnectors).
import { View } from "react-native";

import { Button } from "../../../ui/Button";
import { Card, CardActions } from "../../../ui/Card";
import { Notice } from "../../../ui/Notice";
import { Pill } from "../../../ui/Pill";
import { Section } from "../../../ui/Section";
import { SwitchRow } from "../../../ui/SwitchRow";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { openSheet } from "../../sheets/catalog";
import { settingsApi, type ModelConnection } from "../api";
import { useConnections, useModelProviders } from "../queries";
import { providerName } from "../rules";
import { useAction } from "../useAction";
import { SettingsPage } from "../SettingsPage";
import { useIsAdmin } from "./AdminScreen";

export function ModelConnectionsScreen() {
  const st = useStyles();
  const { isAdmin, known } = useIsAdmin();
  const own = useConnections();
  const providers = useModelProviders(isAdmin);
  const list = own.data ?? [];
  return (
    <SettingsPage title="Model connections" subtitle={null} testID="screen-admin-model-connections" error={own.error} onRetry={() => void own.refetch()} loading={own.isPending && !own.data} onRefresh={() => own.refetch()} fallback="Couldn't load the model connections.">
      {known && !isAdmin ? (
        <Notice kind="info" testID="model-connections-not-allowed">
          Only site administrators can open this page.
        </Notice>
      ) : null}
      <Section title="Connected providers" intro="A provider connected with your own key adds its models to your menus.">
        {list.length ? list.map((c) => <ConnectionCard key={c.id} connection={c} />) : <Text variant="small" tone="muted">No providers connected.</Text>}
      </Section>
      <Section title="Available providers" intro="Connecting a provider (its keys and model discovery) is done on the website: Settings → Models.">
        <View style={st.pills}>
          {(providers.data ?? []).map((p) => (
            <Pill key={p.provider} label={providerName(p.provider)} testID={`provider-${p.provider}`} />
          ))}
        </View>
      </Section>
    </SettingsPage>
  );
}

function ConnectionCard({ connection }: { connection: ModelConnection }) {
  const st = useStyles();
  const name = providerName(connection.provider);
  const toggle = useAction((enabled: boolean) => settingsApi.setConnectionEnabled(connection.id, enabled), { failed: `Couldn't change ${name}`, refresh: [["model-connections"]] });
  const remove = useAction(() => settingsApi.deleteConnection(connection.id), { done: `${name} removed`, failed: `Couldn't remove ${name}`, refresh: [["model-connections"], ["chat-model"], ["model-roles"]] });
  return (
    <Card testID={`connection-${connection.id}`}>
      <View style={st.head}>
        <Text variant="label" style={st.grow}>
          {name}
        </Text>
        {!connection.enabled ? <Pill label="Off" /> : null}
      </View>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {connection.base_url || "Provider default endpoint"} · {(connection.models ?? []).length} {(connection.models ?? []).length === 1 ? "model" : "models"}
        {connection.has_api_key ? " · key set" : ""}
      </Text>
      <SwitchRow label="Enabled" value={connection.enabled} disabled={toggle.busy} onChange={(v) => void toggle.run(v)} testID={`connection-${connection.id}-enabled`} />
      <CardActions>
        <Button small kind="ghost" icon="delete" label="Delete" busy={remove.busy} onPress={() => openSheet("confirm", { title: "Delete this provider?", body: `${name} and all of its models will be removed from your account. This cannot be undone.`, confirmLabel: "Delete", destructive: true, onConfirm: () => void remove.run(), testID: "connection-delete" })} testID={`connection-${connection.id}-delete`} />
      </CardActions>
    </Card>
  );
}

const useStyles = makeStyles(() => ({
  head: { flexDirection: "row", alignItems: "center", gap: space[2] },
  grow: { flex: 1, minWidth: 0 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: space[1] },
}));
