// Google Drive (plan §2.7): this account's Drive. Connect (or Reconnect when
// Google no longer accepts the grant) through the browser hand-off
// (handoff.ts), Disconnect (the server revokes the grant at Google), the
// connection's Enabled switch, and the syncing settings.
// "Files kept in sync" lists what the connection re-reads on each sync (the
// web's google-drive-config.tsx: `selected_files`, and any `selected_folders`
// an older connection still has) by name, each with Remove, which saves the
// connector's config without it (PUT the connector, the web's
// onConfigChange). Adding files to the list is the web's Picker on this
// page; on the phone files are picked from a notebook (Add sources → Google
// Drive, through the hand-off's Picker page).
import { useState } from "react";
import { View } from "react-native";

import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { Icon } from "../../../ui/Icon";
import { IconButton } from "../../../ui/IconButton";
import { Notice } from "../../../ui/Notice";
import { Section } from "../../../ui/Section";
import { Text } from "../../../ui/Text";
import { useToast } from "../../../ui/Toast";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { openSheet } from "../../sheets/catalog";
import { settingsApi } from "../api";
import { useConnectors, useDriveConnection, useInvalidateSettings } from "../queries";
import { useAction } from "../useAction";
import { SettingsPage } from "../SettingsPage";
import { isEnabled } from "../rules";
import { connectorIdOf, EnabledSwitch, IndexingSettings } from "./ConnectorSettings";
import { driveOutcomeMessage, runHandoff } from "./handoff";

export function DriveConnectorScreen() {
  const st = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const connection = useDriveConnection();
  const connectors = useConnectors();
  const invalidate = useInvalidateSettings();
  const [connecting, setConnecting] = useState(false);
  const data = connection.data;
  const connected = !!data?.connector_id;
  const row = connectors.data?.find((c) => c.id === data?.connector_id);
  const refresh = () => {
    void invalidate("google-drive");
    void invalidate("connectors");
  };

  const connect = async () => {
    setConnecting(true);
    try {
      const outcome = await runHandoff("drive_connect");
      if (outcome.kind === "done") {
        const said = driveOutcomeMessage(outcome.status);
        if (said) toast(said.text, { error: said.error });
      }
      refresh();
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Couldn't connect Google Drive. Try again.", { error: true });
    } finally {
      setConnecting(false);
    }
  };
  const disconnect = useAction(
    // Not `data!.connector_id`: the React Compiler memoises a closure on the paths it reads, so that one would be read while rendering, before the connection has loaded.
    () => settingsApi.driveDisconnect(connectorIdOf(data)),
    {
      done: (r) => (r.revoked ? "Google Drive disconnected" : "Disconnected. Google did not confirm the access was removed; remove it under Security → Third-party connections in your Google Account."),
      failed: "Couldn't disconnect. Try again.",
      refresh: [["google-drive"], ["connectors"]],
    },
  );
  const synced = syncedItems(row?.config);
  const selected = synced.length;
  const remove = useAction(
    (item: SyncedItem) => {
      const config = row?.config ?? {};
      const next = withoutSynced(config, item);
      return settingsApi.updateConnector(row!.id, { config: next });
    },
    { done: "Removed from the files kept in sync", failed: "Couldn't remove it. Try again.", refresh: [["connectors"]] },
  );

  return (
    <SettingsPage title="Google Drive" testID="screen-connector-google-drive" error={connection.error} onRetry={() => void connection.refetch()} loading={connection.isPending && !data} onRefresh={() => Promise.all([connection.refetch(), connectors.refetch()])} fallback="Couldn't load the Google Drive connection.">
      {data?.configured === false ? (
        <Notice kind="info" testID="drive-not-configured">
          Google Drive is not set up on this server yet.
        </Notice>
      ) : (
        <>
          <Card testID="drive-status">
            <View style={st.row}>
              <View style={[st.icon, { backgroundColor: colors.muted }]}>
                <Icon name="drive" size={20} />
              </View>
              <View style={st.text}>
                <Text variant="label" testID="drive-account">
                  {connected ? (data?.account_email ? `Connected as ${data.account_email}` : "Connected") : "Google Drive"}
                </Text>
                <Text variant="caption" tone="muted">
                  {connected ? "Only the files you pick are shared with this app." : "Pick files from your Google Drive"}
                </Text>
              </View>
            </View>
            {connected && data?.needs_reconnect ? (
              <Text variant="small" tone="warning" accessibilityRole="alert" testID="drive-needs-reconnect">
                This connection needs renewing. Reconnect to keep picking files.
              </Text>
            ) : null}
            <View style={st.actions}>
              <Button small kind={connected ? "outline" : "primary"} icon={connected ? "refresh" : "link"} label={connected ? "Reconnect" : "Connect"} busy={connecting} onPress={() => void connect()} testID="drive-connect" />
              {connected ? (
                <Button
                  small
                  kind="ghost"
                  icon="delete"
                  label="Disconnect"
                  busy={disconnect.busy}
                  onPress={() => openSheet("confirm", { title: "Disconnect Google Drive?", body: "This disconnects Google Drive. Files you already added stay.", confirmLabel: "Disconnect", destructive: true, onConfirm: () => void disconnect.run(), testID: "drive-disconnect" })}
                  testID="drive-disconnect-open"
                />
              ) : null}
            </View>
          </Card>
          {connected && row ? <EnabledSwitch connectorId={row.id} name="Google Drive" enabled={isEnabled(row)} /> : null}
          {connected && data?.connector_id && row ? (
            <Section title="Files kept in sync">
              <Text variant="caption" tone="muted" testID="drive-selected">
                {selected ? "Changed files are re-read on each sync." : "No files are kept in sync yet."} Pick files from a notebook: Add sources → Google Drive.
              </Text>
              {synced.map((item) => (
                <View key={`${item.kind}-${item.id}`} style={st.fileRow} testID={`drive-synced-${item.id}`}>
                  <Icon name={item.kind === "folder" ? "folder" : "file"} size={16} color={colors.mutedFg} />
                  <Text variant="small" numberOfLines={1} style={st.fileName}>
                    {item.name}
                  </Text>
                  <IconButton icon="close" size={16} label={`Remove ${item.name}`} disabled={remove.busy} onPress={() => void remove.run(item)} testID={`drive-synced-${item.id}-remove`} />
                </View>
              ))}
            </Section>
          ) : null}
          {connected && row ? <IndexingSettings connector={row} vision quickIndexDisabledReason={selected ? null : "Pick at least one file from a notebook to enable syncing."} /> : null}
        </>
      )}
    </SettingsPage>
  );
}

export type SyncedItem = { kind: "file" | "folder"; id: string; name: string };

/** What a Drive connection keeps in sync, from its config: its files, then any folders an older connection kept. */
export function syncedItems(config: Record<string, unknown> | null | undefined): SyncedItem[] {
  const list = (v: unknown, kind: SyncedItem["kind"]): SyncedItem[] =>
    Array.isArray(v) ? v.flatMap((x) => (x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string" ? [{ kind, id: (x as { id: string }).id, name: String((x as { name?: unknown }).name ?? (x as { id: string }).id) }] : [])) : [];
  return [...list(config?.selected_files, "file"), ...list(config?.selected_folders, "folder")];
}

/** The connector's config without one synced item, everything else as it was. */
export function withoutSynced(config: Record<string, unknown>, item: SyncedItem): Record<string, unknown> {
  const field = item.kind === "folder" ? "selected_folders" : "selected_files";
  const kept = Array.isArray(config[field]) ? (config[field] as { id?: unknown }[]).filter((x) => x?.id !== item.id) : [];
  return { ...config, [field]: kept };
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  icon: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0, gap: 2 },
  actions: { flexDirection: "row", gap: space[2], flexWrap: "wrap", paddingTop: space[1] },
  fileRow: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 44 },
  fileName: { flex: 1, minWidth: 0 },
}));
