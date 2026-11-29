// One MCP server (plan §2.7): its name, address, transport, how it is
// signed in to and its headers (every secret masked by the server), who
// provided it (the connectors list, rules.ts mcpServerOrigin), a refused key
// said plainly with Edit to enter it again, Test (the server connects with
// the stored secrets and lists the tools; 10 a minute), Edit (the server
// sheet) and Delete. Its tools run
// without asking unless marked "ask first" under Admin → Agent permissions,
// with every other tool; the screen says so.
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { errorMessage } from "../../../lib/api/errors";
import { Button } from "../../../ui/Button";
import { Card, CardActions } from "../../../ui/Card";
import { Notice } from "../../../ui/Notice";
import { Pill } from "../../../ui/Pill";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { openSheet } from "../../sheets/catalog";
import { settingsApi, type McpTest } from "../api";
import { authForWrite, mcpKeyRefused } from "../rules";
import { useMcpConnectionConfig, useMcpServers } from "../queries";
import { useAction } from "../useAction";
import { SettingsPage } from "../SettingsPage";
import { authLine, headerLines, serverOriginLabel } from "./mcpWords";

export function McpServerScreen() {
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const id = Number(serverId);
  const st = useStyles();
  const servers = useMcpServers();
  const server = servers.data?.find((s) => s.id === id);
  const config = server?.server_config;
  const connection = useMcpConnectionConfig(id);
  const origin = serverOriginLabel(connection);
  const keyRefused = mcpKeyRefused(connection);
  const [test, setTest] = useState<McpTest | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const runTest = async () => {
    if (!server || !config) return;
    // The saved settings, masks and all: with the server's id the API tests with the stored secrets.
    const auth = authForWrite(config.auth);
    setTesting(true);
    setTest(null);
    setTestError(null);
    try {
      if (!auth) throw new Error("This server's sign-in can't be tested from the app.");
      setTest(await settingsApi.testMcp({ url: config.url, transport: config.transport === "sse" ? "sse" : "streamable-http", auth, headers: config.headers ?? {}, connector_id: server.id }));
    } catch (e) {
      setTestError(errorMessage(e, "Failed to connect"));
    } finally {
      setTesting(false);
    }
  };
  const remove = useAction(() => settingsApi.deleteMcp(id), { done: "MCP server removed", failed: "Couldn't remove this server. Try again.", refresh: [["mcp-servers"], ["connectors"]], after: () => router.back() });
  const loading = servers.isPending && !servers.data;
  return (
    <SettingsPage title={server?.name ?? "MCP server"} testID="screen-connector-mcp-server" error={servers.error} onRetry={() => void servers.refetch()} loading={loading} onRefresh={() => servers.refetch()} fallback="Couldn't load this server.">
      {!server && !loading ? (
        <Notice kind="error" testID="mcp-server-missing">
          This server is no longer connected.
        </Notice>
      ) : server && config ? (
        <>
          {keyRefused ? (
            <Notice kind="error" title="The server refused its key" testID="mcp-server-key-refused">
              Its tools stop working until the key is right. Edit the server to enter it again.
            </Notice>
          ) : null}
          <Card testID="mcp-server-config">
            <View style={st.head}>
              <Text variant="label" style={st.grow} numberOfLines={2}>
                {server.name}
              </Text>
              {origin ? <Pill label={origin} tone={origin === "Your server" ? "muted" : "brand"} testID="mcp-server-origin" /> : null}
            </View>
            <Text variant="caption" tone="muted" selectable testID="mcp-server-url">
              {config.url}
            </Text>
            <Text variant="caption" tone="muted">
              Transport: {config.transport}
            </Text>
            <Text variant="caption" tone="muted" style={st.mono} testID="mcp-server-auth">
              {authLine(config.auth)}
            </Text>
            {headerLines(config.headers).map((h) => (
              <Text key={h.name} variant="caption" tone="muted" numberOfLines={1} style={st.mono}>
                {h.name}: {h.value}
              </Text>
            ))}
            <CardActions>
              <Button small kind="outline" icon="edit" label="Edit" onPress={() => openSheet("mcp-server", { server })} testID="mcp-server-edit" />
              <Button small kind="secondary" icon="zap" label="Test connection" busy={testing} onPress={() => void runTest()} testID="mcp-server-test" />
              <Button
                small
                kind="ghost"
                icon="delete"
                label="Delete"
                busy={remove.busy}
                onPress={() => openSheet("confirm", { title: `Remove ${server.name}?`, body: "Your chats will lose access to this server's tools.", confirmLabel: "Remove", destructive: true, onConfirm: () => void remove.run(), testID: "mcp-server-delete" })}
                testID="mcp-server-delete-open"
              />
            </CardActions>
          </Card>
          {test || testError ? (
            <Notice kind={test?.status === "success" ? "success" : "error"} title={test?.status === "success" ? "Connection successful" : "Connection failed"} testID="mcp-server-test-result">
              <Text variant="small" tone={test?.status === "success" ? "success" : "danger"}>
                {test?.status === "success" ? `Successfully connected. Found ${test.tools.length} ${test.tools.length === 1 ? "tool" : "tools"}.` : (testError ?? test?.message ?? "Failed to connect")}
              </Text>
              {test && test.tools.length ? (
                <>
                  <Button small kind="ghost" icon={showTools ? "up" : "down"} label={showTools ? "Hide the tools" : "Show the tools"} onPress={() => setShowTools((v) => !v)} testID="mcp-server-test-tools" />
                  {showTools
                    ? test.tools.map((tool) => (
                        <Text key={tool.name} variant="caption" tone="muted" style={st.mono}>
                          • {tool.name}
                        </Text>
                      ))
                    : null}
                </>
              ) : null}
            </Notice>
          ) : null}
          <Text variant="caption" tone="muted" testID="mcp-ask-first-note">
            This server’s tools run without asking. To approve one each time, switch on Ask first for it in Admin → Agent permissions.
          </Text>
        </>
      ) : null}
    </SettingsPage>
  );
}

const useStyles = makeStyles(() => ({
  head: { flexDirection: "row", alignItems: "center", gap: space[2] },
  grow: { flex: 1, minWidth: 0 },
  mono: { fontFamily: "monospace" },
}));
