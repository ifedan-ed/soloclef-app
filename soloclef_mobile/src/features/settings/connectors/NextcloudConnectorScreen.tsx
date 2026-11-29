// Nextcloud (plan §2.7): this account's Nextcloud, through
// Nextcloud's Login Flow v2, which works as it is: the server starts a
// login, the phone opens its page in the browser sheet, and the app polls
// the server (which polls Nextcloud) until the connection is saved. Then
// Reconnect, Disconnect (the server revokes the app password in Nextcloud)
// and the connection's Enabled switch. Files are picked from a notebook.
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { ApiError } from "../../../lib/api/errors";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { Icon } from "../../../ui/Icon";
import { Notice } from "../../../ui/Notice";
import { Section } from "../../../ui/Section";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { Text } from "../../../ui/Text";
import { useToast } from "../../../ui/Toast";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { openSheet } from "../../sheets/catalog";
import { settingsApi } from "../api";
import { useConnectors, useInvalidateSettings, useNextcloudConnection } from "../queries";
import { useAction } from "../useAction";
import { SettingsPage } from "../SettingsPage";
import { isEnabled } from "../rules";
import { connectorIdOf, EnabledSwitch } from "./ConnectorSettings";

/** Poll every 2 s while the person is likely signing in, then every 5 s (the web's rule). docs/limits.md, "Polling". */
export const NEXTCLOUD_POLL_FAST_MS = 2000;
export const NEXTCLOUD_POLL_SLOW_MS = 5000;
export const NEXTCLOUD_POLL_FAST_FOR_MS = 2 * 60_000;

export function pollDelay(elapsedMs: number): number {
  return elapsedMs < NEXTCLOUD_POLL_FAST_FOR_MS ? NEXTCLOUD_POLL_FAST_MS : NEXTCLOUD_POLL_SLOW_MS;
}

type Flow = { phase: "idle" } | { phase: "starting" } | { phase: "waiting"; flowId: string; loginUrl: string; expiresAt: number } | { phase: "expired" } | { phase: "failed"; reason: string };

/** The web's words for a failed or finished attempt (nextcloud_connect messages). */
export function flowFailure(error: unknown): Flow {
  if (!(error instanceof ApiError)) return { phase: "failed", reason: "Couldn't reach Nextcloud. Try again." };
  if (error.code === "nextcloud_login_expired" || error.status === 404) return { phase: "expired" };
  if (error.status === 429) return { phase: "failed", reason: "Too many attempts. Wait a minute and try again." };
  if (error.code === "nextcloud_not_configured" || error.status === 503) return { phase: "failed", reason: "Nextcloud is not set up on this server yet." };
  if (error.code === "nextcloud_login_unusable") return { phase: "failed", reason: "Nextcloud granted access, but your files could not be read. Try again." };
  return { phase: "failed", reason: "Couldn't reach Nextcloud. Try again." };
}

export function NextcloudConnectorScreen() {
  const st = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const connection = useNextcloudConnection();
  const connectors = useConnectors();
  const invalidate = useInvalidateSettings();
  const [flow, setFlow] = useState<Flow>({ phase: "idle" });
  const waiting = useRef<string | null>(null);
  const data = connection.data;
  const connected = !!data?.connector_id;
  const row = connectors.data?.find((c) => c.id === data?.connector_id);
  const server = data?.server ?? "";

  const start = async () => {
    setFlow({ phase: "starting" });
    try {
      const started = await settingsApi.nextcloudLogin();
      waiting.current = started.flow_id;
      setFlow({ phase: "waiting", flowId: started.flow_id, loginUrl: started.login_url, expiresAt: Date.now() + started.expires_in * 1000 });
      sheets.whenClear(() => void WebBrowser.openBrowserAsync(started.login_url).catch(() => {}));
    } catch (e) {
      setFlow(flowFailure(e));
    }
  };
  const cancel = () => {
    const flowId = waiting.current;
    waiting.current = null;
    setFlow({ phase: "idle" });
    if (flowId) void settingsApi.nextcloudCancel(flowId).catch(() => undefined);
  };
  const flowId = flow.phase === "waiting" ? flow.flowId : null;
  const expiresAt = flow.phase === "waiting" ? flow.expiresAt : 0;
  useEffect(() => {
    if (!flowId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const begun = Date.now();
    const tick = async () => {
      if (stopped) return;
      if (Date.now() >= expiresAt) {
        waiting.current = null;
        setFlow({ phase: "expired" });
        return;
      }
      try {
        const progress = await settingsApi.nextcloudPoll(flowId);
        if (stopped) return;
        if (progress.status === "connected") {
          waiting.current = null;
          setFlow({ phase: "idle" });
          toast("Nextcloud connected");
          void invalidate("nextcloud");
          void invalidate("connectors");
          return;
        }
      } catch (e) {
        if (stopped) return;
        waiting.current = null;
        setFlow(flowFailure(e));
        return;
      }
      timer = setTimeout(tick, pollDelay(Date.now() - begun));
    };
    timer = setTimeout(tick, pollDelay(0));
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [flowId, expiresAt, toast, invalidate]);
  // Leaving the page mid-attempt: tell the server to stop keeping it.
  useEffect(
    () => () => {
      const pending = waiting.current;
      if (pending) void settingsApi.nextcloudCancel(pending).catch(() => undefined);
    },
    [],
  );

  const disconnect = useAction(
    // Not `data!.connector_id`: the React Compiler memoises a closure on the paths it reads, so that one would be read while rendering, before the connection has loaded.
    () => settingsApi.nextcloudDisconnect(connectorIdOf(data)),
    {
      done: (r) => (r.revoked ? "Nextcloud disconnected" : "Disconnected. Nextcloud did not confirm the app password was removed; remove “Soloclef” under Settings → Security in Nextcloud."),
      failed: "Couldn't disconnect. Try again.",
      refresh: [["nextcloud"], ["connectors"]],
    },
  );
  const busy = flow.phase === "starting" || flow.phase === "waiting";

  return (
    <SettingsPage title="Nextcloud" testID="screen-connector-nextcloud" error={connection.error} onRetry={() => void connection.refetch()} loading={connection.isPending && !data} onRefresh={() => Promise.all([connection.refetch(), connectors.refetch()])} fallback="Couldn't load the Nextcloud connection.">
      {data?.configured === false ? (
        <Notice kind="info" testID="nextcloud-not-configured">
          Nextcloud is not set up on this server yet.
        </Notice>
      ) : (
        <>
          <Card testID="nextcloud-status">
            <View style={st.row}>
              <View style={[st.icon, { backgroundColor: colors.muted }]}>
                <Icon name="cloud" size={20} />
              </View>
              <View style={st.text}>
                <Text variant="label" testID="nextcloud-account">
                  {connected && data?.account ? `Connected as ${data.account.display_name}` : "Nextcloud"}
                </Text>
                <Text variant="caption" tone="muted">
                  {connected && data?.account ? `${data.account.user_id} on ${server}` : `Connect your Nextcloud (${server})`}
                </Text>
              </View>
            </View>
            {connected && data?.needs_reconnect && flow.phase !== "waiting" ? (
              <Text variant="small" tone="warning" accessibilityRole="alert" testID="nextcloud-needs-reconnect">
                This connection needs renewing. Reconnect to keep picking files.
              </Text>
            ) : null}
            <View style={st.actions}>
              <Button small kind={connected ? "outline" : "primary"} icon={connected ? "refresh" : "link"} label={connected ? "Reconnect" : "Connect"} busy={flow.phase === "starting"} disabled={busy} onPress={() => void start()} testID="nextcloud-connect" />
              {connected ? (
                <Button
                  small
                  kind="ghost"
                  icon="delete"
                  label="Disconnect"
                  busy={disconnect.busy}
                  onPress={() => openSheet("confirm", { title: "Disconnect Nextcloud?", body: "This disconnects Nextcloud. Files you already added stay.", confirmLabel: "Disconnect", destructive: true, onConfirm: () => void disconnect.run(), testID: "nextcloud-disconnect" })}
                  testID="nextcloud-disconnect-open"
                />
              ) : null}
            </View>
          </Card>
          {flow.phase === "waiting" ? (
            <Card testID="nextcloud-waiting">
              <Text variant="small" accessibilityLiveRegion="polite">
                Sign in and grant access in the browser. This page connects by itself.
              </Text>
              <View style={st.actions}>
                <Button small kind="secondary" icon="open" label={`Sign in to ${server}`} onPress={() => sheets.whenClear(() => void WebBrowser.openBrowserAsync(flow.loginUrl).catch(() => {}))} testID="nextcloud-open-login" />
                <Button small kind="ghost" label="Cancel" onPress={cancel} testID="nextcloud-cancel" />
              </View>
            </Card>
          ) : flow.phase === "expired" || flow.phase === "failed" ? (
            <Notice kind="error" testID="nextcloud-flow-problem">
              <Text variant="small" tone="danger">
                {flow.phase === "expired" ? "The sign-in expired. Start again." : flow.reason}
              </Text>
              <Button small kind="outline" label="Try again" onPress={() => void start()} testID="nextcloud-retry" />
            </Notice>
          ) : null}
          {connected && row ? (
            <Section>
              <EnabledSwitch connectorId={row.id} name="Nextcloud" enabled={isEnabled(row)} />
              <Text variant="caption" tone="muted">
                Pick files from a notebook: Add sources → From a connector. Each pick is imported once; nothing syncs.
              </Text>
            </Section>
          ) : null}
        </>
      )}
    </SettingsPage>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  icon: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0, gap: 2 },
  actions: { flexDirection: "row", gap: space[2], flexWrap: "wrap", paddingTop: space[1] },
}));
