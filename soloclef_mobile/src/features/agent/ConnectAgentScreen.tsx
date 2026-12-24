// More → Connect your agent (plan §2.9; the web's ConnectAgentDialog). Every
// agent connects with an API key, as on the website: the key is made here
// (turning API access on in the same tap when it is off: agentKey.ts), shown
// once with Copy, and put straight into the config shown for each of the
// eight agents, Remote (this server) or Self-host, with Copy. Until a key is
// made the config carries the placeholder. The snippets are the web's
// own (lib/agent/mcpClients, synced by scripts/sync-web.mjs), so the two never
// disagree. There is no other way in: the server's agent sign-in (a client ID
// and secret for claude.ai and ChatGPT) was removed on 2026-11-15, and its
// route is now only a compatibility answer for older installed bundles.
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { errorMessage } from "../../lib/api/errors";
import { serverUrl } from "../../lib/api/server";
import { APP_NAME, SERVER_NAME } from "../../lib/appName/appName";
import { useLocale } from "../../lib/i18n/locale";
import { API_KEY_PLACEHOLDER, DEFAULT_SERVER_COMMAND, MCP_CLIENTS, type McpTransport } from "../../lib/agent/mcpClients";
import { Button } from "../../ui/Button";
import { Header } from "../../ui/Header";
import { IconButton } from "../../ui/IconButton";
import { Screen } from "../../ui/Screen";
import { Segmented } from "../../ui/Segmented";
import { Text } from "../../ui/Text";
import { useToast } from "../../ui/Toast";
import { feel } from "../../ui/haptics";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../ui/theme/tokens";
import { useColumn } from "../../ui/layout/useWide";
import { CopyField } from "../../ui/CopyField";
import { useNoScreenCapture } from "../../ui/useNoScreenCapture";
import { usePatMutations } from "../apiAccess/patQueries";
import { useMe } from "../settings/account";
import { settingsApi } from "../settings/api";
import { useAccountSettings, useInvalidateSettings } from "../settings/queries";
import { agentKeyButtonLabel, createAgentKey } from "./agentKey";

/** The chosen server's MCP server, behind the same host as its website. */
export const mcpUrl = () => `${serverUrl()}/mcp`;

export function ConnectAgentScreen() {
  const st = useStyles();
  const column = useColumn();
  // The key made here, held only while the screen is open: it is shown once,
  // and the configs below carry it. Leaving the screen forgets it.
  const [apiKey, setApiKey] = useState<string | null>(null);
  return (
    <Screen edges={["top", "bottom", "left", "right"]} testID="screen-you-connect-agent">
      <Header title="Connect your agent" />
      <ScrollView contentContainerStyle={[st.body, column]}>
        <Text variant="small" tone="muted">
          Give your agent your {APP_NAME} knowledge base. It works only while API access is on.
        </Text>
        <AgentKeyStep apiKey={apiKey} onCreated={setApiKey} />
        <AgentConfigSection apiKey={apiKey} />
      </ScrollView>
    </Screen>
  );
}

/**
 * Step one: a key that works. Off: one button turns API access on and makes
 * the key (the web's "Turn on and create key"); on: "Create key". Screen
 * capture is blocked while the key shows, as on the API access sheet.
 */
function AgentKeyStep({ apiKey, onCreated }: { apiKey: string | null; onCreated: (key: string) => void }) {
  const st = useStyles();
  const toast = useToast();
  const locale = useLocale();
  const me = useMe();
  const settings = useAccountSettings();
  const invalidate = useInvalidateSettings();
  const { create } = usePatMutations(me.data?.id);
  const [busy, setBusy] = useState(false);
  useNoScreenCapture(!!apiKey, "agent-api-key");
  const accessOn = settings.data?.api_access_enabled === true;

  const make = async () => {
    setBusy(true);
    try {
      const created = await createAgentKey({
        accessOn,
        enableAccess: async () => {
          await settingsApi.updateSettings({ api_access_enabled: true });
          // API access shows the switch from this read: it must not stay "off" after this tap.
          void invalidate("settings");
        },
        createKey: (body) => create.mutateAsync(body),
        locale,
      });
      onCreated(created.token);
    } catch (e) {
      toast(errorMessage(e, "Couldn't create the API key. Try again."), { error: true });
    } finally {
      setBusy(false);
    }
  };

  if (apiKey) {
    return (
      <View style={st.section} testID="agent-key-created">
        <CopyField label="API key" value={apiKey} testID="agent-key-token" />
        <Text variant="caption" tone="muted">
          Shown once. It is already in the setup below.
        </Text>
      </View>
    );
  }
  return (
    <View style={st.keyStep} testID="agent-key-step">
      <View style={st.flex}>
        <Text variant="label">API key</Text>
        <Text variant="caption" tone="muted" testID="agent-key-access">
          {settings.data ? (accessOn ? "API access is on" : "API access is off") : settings.error ? errorMessage(settings.error, "Could not load API access.") : " "}
        </Text>
      </View>
      <Button
        label={agentKeyButtonLabel(accessOn)}
        small
        busy={busy}
        // Until the setting is read the button cannot know whether to turn access on.
        disabled={!settings.data}
        onPress={() => void make()}
        testID="agent-key-create"
      />
    </View>
  );
}

function AgentConfigSection({ apiKey }: { apiKey: string | null }) {
  const st = useStyles();
  const toast = useToast();
  const [transport, setTransport] = useState<McpTransport>("remote");
  const [clientId, setClientId] = useState(MCP_CLIENTS[0].id);
  const client = MCP_CLIENTS.find((c) => c.id === clientId) ?? MCP_CLIENTS[0];
  const snippet = client[transport];
  const config = snippet.build({ remoteUrl: mcpUrl(), apiKey: apiKey ?? API_KEY_PLACEHOLDER, baseUrl: serverUrl(), serverCommand: DEFAULT_SERVER_COMMAND });
  const copy = async () => {
    const ok = await Clipboard.setStringAsync(config).catch(() => false);
    toast(ok ? "Configuration copied" : "Couldn't copy the configuration", { error: !ok });
  };
  return (
    <View style={st.section} testID="agent-coding">
      <Text variant="small" tone="muted">
        {apiKey ? "Choose your agent, then paste its config: your new key is in it." : `Create a key above, or use one you have and replace ${API_KEY_PLACEHOLDER} with it. Then choose your agent and paste its config.`}
      </Text>
      <Button label="API access" kind="outline" small icon="key" onPress={() => router.push("/you/api-access")} testID="agent-api-access" style={st.selfStart} />
      <Segmented<McpTransport>
        value={transport}
        onChange={setTransport}
        label="Where the MCP server runs"
        testID="agent-transport"
        options={[
          { value: "remote", label: "Remote", testID: "agent-transport-remote" },
          { value: "stdio", label: "Self-host", testID: "agent-transport-stdio" },
        ]}
      />
      <Text variant="caption" tone="muted">
        {transport === "remote" ? "This server, nothing to install." : `Runs the MCP server on your own computer against this ${SERVER_NAME}.`}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips} accessibilityRole="tablist" accessibilityLabel="Agent">
        {MCP_CLIENTS.map((c) => {
          const on = c.id === clientId;
          return (
            <Pressable
              key={c.id}
              testID={`agent-client-${c.id}`}
              accessibilityRole="tab"
              aria-selected={on}
              accessibilityLabel={c.label}
              onPress={() => {
                if (on) return;
                feel("choice");
                setClientId(c.id);
              }}
              style={[st.chip, on && st.chipOn]}
            >
              <Text variant="small" tone={on ? "inverse" : "default"}>
                {c.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Steps steps={snippet.steps} testID={`agent-${client.id}-steps`} />
      <View style={st.configHead}>
        <Text variant="caption" tone="muted" style={st.mono} testID="agent-config-file">
          {snippet.configFile}
        </Text>
        <IconButton icon="copy" label="Copy configuration" onPress={() => void copy()} testID="agent-config-copy" />
      </View>
      <ScrollView horizontal style={st.code} contentContainerStyle={st.codeInner}>
        <Text variant="caption" style={st.mono} selectable testID="agent-config">
          {config}
        </Text>
      </ScrollView>
    </View>
  );
}

function Steps({ steps, testID }: { steps: string[]; testID: string }) {
  const st = useStyles();
  return (
    <View style={st.steps} testID={testID}>
      {steps.map((step, i) => (
        <View key={step} style={st.step}>
          <Text variant="small" tone="muted" style={st.stepNumber}>
            {i + 1}.
          </Text>
          <Text variant="small" style={st.stepText}>
            {step}
          </Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[4], paddingBottom: space[8] },
  section: { gap: space[3] },
  keyStep: { flexDirection: "row", alignItems: "center", gap: space[3], borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space[3] },
  flex: { flex: 1 },
  selfStart: { alignSelf: "flex-start" },
  steps: { gap: space[1] },
  step: { flexDirection: "row", gap: space[2] },
  stepNumber: { width: 20 },
  stepText: { flex: 1 },
  chips: { gap: space[2], paddingVertical: space[1] },
  chip: { borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, paddingHorizontal: space[3], minHeight: 36, justifyContent: "center" },
  chipOn: { backgroundColor: c.primary, borderColor: c.primary },
  configHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  code: { borderWidth: 1, borderColor: c.border, borderRadius: radius.md, backgroundColor: c.panel },
  codeInner: { padding: space[3] },
  mono: { fontFamily: "monospace" },
}));
