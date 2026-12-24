// The settings every connector (Google Drive, Nextcloud, Email) has on its
// page: Enabled (the connection's own switch, as the web's edit view shows
// it), periodic sync with
// its frequency, the vision model for images (Drive), Quick Index, and
// Disconnect. Each saves at once through the connector's update route.
import { View } from "react-native";

import { APP_NAME } from "../../../lib/appName/appName";
import { Button } from "../../../ui/Button";
import { Notice } from "../../../ui/Notice";
import { Section } from "../../../ui/Section";
import { Select } from "../../../ui/Select";
import { SwitchRow } from "../../../ui/SwitchRow";
import { Text } from "../../../ui/Text";
import { makeStyles } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import { relativeDate } from "../../../lib/format/dates";
import { settingsApi, type ConnectorRow } from "../api";
import { ENABLED_LABEL } from "../rules";
import { useAction } from "../useAction";

/** The web's sync frequencies (periodic-sync-config.tsx). */
export const SYNC_FREQUENCIES = [
  { value: "5", label: "Every 5 minutes" },
  { value: "15", label: "Every 15 minutes" },
  { value: "60", label: "Every hour" },
  { value: "360", label: "Every 6 hours" },
  { value: "720", label: "Every 12 hours" },
  { value: "1440", label: "Every day" },
  { value: "10080", label: "Every week" },
];

/** A connection's connector id, for an action on it: the Disconnect button shows only once there is one. */
export function connectorIdOf(connection: { connector_id?: number | null } | undefined): number {
  const id = connection?.connector_id;
  if (!id) throw new Error("Not connected");
  return id;
}

/**
 * The switch: whether this connection is on (PUT .../{id}/enabled). Off, the
 * connection stays connected and is left out of chats, automations and
 * sources. `enabled` is what the connections list says; the write answers
 * the connection, and the list is read again.
 */
export function EnabledSwitch({ connectorId, name, enabled, testID = "connector-enabled" }: { connectorId: number; name: string; enabled: boolean; testID?: string }) {
  const toggle = useAction((on: boolean) => settingsApi.setConnectorEnabled(connectorId, on), { failed: `Failed to change ${name}`, refresh: [["connectors"]] });
  return (
    <SwitchRow
      label={ENABLED_LABEL}
      accessibilityLabel={testID === "connector-enabled" ? ENABLED_LABEL : `${name}: ${ENABLED_LABEL}`}
      detail="Off, this connection is left out of chats, automations and sources; it stays connected."
      value={enabled}
      disabled={toggle.busy}
      onChange={(v) => void toggle.run(v)}
      testID={testID}
    />
  );
}

/** Periodic sync, the vision model and Quick Index for an indexable connector (Google Drive). */
export function IndexingSettings({ connector, vision, quickIndexDisabledReason }: { connector: ConnectorRow; vision?: boolean; quickIndexDisabledReason?: string | null }) {
  const st = useStyles();
  const update = useAction((body: { periodic_indexing_enabled?: boolean; indexing_frequency_minutes?: number | null; enable_vision_llm?: boolean }) => settingsApi.updateConnector(connector.id, body), { failed: "Failed to save the connector", refresh: [["connectors"]] });
  const index = useAction(() => settingsApi.indexConnector(connector.id), { done: "Connector content indexing started. Check the Inbox for updates.", failed: "Failed to index connector content", refresh: [["connectors"]] });
  const periodicDisabled = !!quickIndexDisabledReason;
  return (
    <Section title="Syncing">
      <Text variant="caption" tone="muted" testID="connector-last-indexed">
        {connector.last_indexed_at ? `Last indexed ${relativeDate(connector.last_indexed_at)}` : "Not indexed yet"}
        {connector.next_scheduled_at ? ` · Next ${relativeDate(connector.next_scheduled_at)}` : ""}
      </Text>
      <SwitchRow label="Periodic sync" detail="Automatically re-index at regular intervals" value={connector.periodic_indexing_enabled} disabled={update.busy || periodicDisabled} onChange={(v) => void update.run({ periodic_indexing_enabled: v, indexing_frequency_minutes: v ? (connector.indexing_frequency_minutes ?? 60) : connector.indexing_frequency_minutes })} testID="connector-periodic" />
      {quickIndexDisabledReason ? (
        <Notice kind="warning" testID="connector-index-needs-files">
          {quickIndexDisabledReason}
        </Notice>
      ) : null}
      {connector.periodic_indexing_enabled ? (
        <Select label="Sync frequency" options={SYNC_FREQUENCIES} value={String(connector.indexing_frequency_minutes ?? 60)} onChange={(v) => void update.run({ indexing_frequency_minutes: Number(v) })} disabled={update.busy} testID="connector-frequency" />
      ) : null}
      {vision ? <SwitchRow label="Enable Vision LLM" detail="Describes images using AI vision (costly, slower)" value={connector.enable_vision_llm} disabled={update.busy} onChange={(v) => void update.run({ enable_vision_llm: v })} testID="connector-vision" /> : null}
      <View style={st.row}>
        <Button small kind="secondary" icon="refresh" label="Quick Index" busy={index.busy} disabled={periodicDisabled || connector.config?.auth_expired === true} onPress={() => void index.run()} testID="connector-quick-index" />
        <Text variant="caption" tone="muted" style={st.grow}>
          You can keep using {APP_NAME} while it syncs; the Inbox says when it is done.
        </Text>
      </View>
    </Section>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  grow: { flex: 1 },
}));
