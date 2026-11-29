// MCP servers (plan §2.7): the remote Model Context Protocol servers this
// account's chats may call, each with its address, how it is signed in to,
// and who provided it (the account's own server with its own key, or a site
// server an administrator added, which must be on the allowed list: read
// from the connectors list, rules.ts mcpServerOrigin). A server whose key
// was refused says so on its row. Add
// opens the server sheet; a row opens the server's page. Whether this
// caller may add one is the server's policy (`can_add`: a person signed in,
// not an API key); header values never reach the phone unmasked and are
// never saved on it (queries.ts: noPersist).
import { router } from "expo-router";

import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { Notice } from "../../../ui/Notice";
import { Pill } from "../../../ui/Pill";
import { Empty } from "../../../ui/Problem";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { View } from "react-native";
import { openSheet } from "../../sheets/catalog";
import type { McpConnector } from "../api";
import { mcpKeyRefused } from "../rules";
import { useMcpConnectionConfig, useMcpPolicy, useMcpServers } from "../queries";
import { SettingsPage } from "../SettingsPage";
import { authLine, serverHost, serverOriginLabel } from "./mcpWords";

export function McpServersScreen() {
  const servers = useMcpServers();
  const policy = useMcpPolicy();
  const canAdd = policy.data?.can_add !== false;
  const list = servers.data ?? [];
  return (
    <SettingsPage
      title="MCP servers"
      testID="screen-connector-mcp"
      error={servers.error}
      onRetry={() => void servers.refetch()}
      loading={servers.isPending && !servers.data}
      onRefresh={() => servers.refetch()}
      right={canAdd ? <Button small kind="primary" icon="plus" label="Add" onPress={() => openSheet("mcp-server", {})} testID="mcp-add" /> : undefined}
      fallback="Couldn't load the MCP servers."
    >
      <Notice kind="info">Connect to a remote Model Context Protocol server. Each MCP server is added as a separate connector; its tools are offered in chat.</Notice>
      {policy.data?.can_add === false ? (
        <Notice kind="warning" testID="mcp-cannot-add">
          MCP servers can only be added from a signed-in session. You can still use the servers already connected in chats.
        </Notice>
      ) : null}
      {list.length ? list.map((server) => <ServerCard key={server.id} server={server} />) : <Empty testID="mcp-empty">No MCP servers yet.</Empty>}
    </SettingsPage>
  );
}

function ServerCard({ server }: { server: McpConnector }) {
  const st = useStyles();
  const connection = useMcpConnectionConfig(server.id);
  const origin = serverOriginLabel(connection);
  const config = server.server_config;
  return (
    <Card onPress={() => router.push({ pathname: "/settings/connectors/mcp/[serverId]", params: { serverId: String(server.id) } })} label={`${server.name}, ${serverHost(config.url)}`} testID={`mcp-${server.id}`}>
      <View style={st.head}>
        <Text variant="label" numberOfLines={1} style={st.grow}>
          {server.name}
        </Text>
        {origin ? <Pill label={origin} tone={origin === "Your server" ? "muted" : "brand"} testID={`mcp-${server.id}-origin`} /> : null}
      </View>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {serverHost(config.url)} · {config.transport}
      </Text>
      <Text variant="caption" tone={mcpKeyRefused(connection) ? "danger" : "muted"} numberOfLines={1} testID={`mcp-${server.id}-auth`}>
        {mcpKeyRefused(connection) ? "The server refused its key" : authLine(config.auth)}
      </Text>
    </Card>
  );
}

const useStyles = makeStyles(() => ({
  head: { flexDirection: "row", alignItems: "center", gap: space[2] },
  grow: { flex: 1, minWidth: 0 },
}));
