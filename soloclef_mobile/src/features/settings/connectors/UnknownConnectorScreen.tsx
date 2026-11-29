// A connector address the app doesn't know (an old link): says so, with
// Back, instead of a blank page.
import { router } from "expo-router";

import { Button } from "../../../ui/Button";
import { Notice } from "../../../ui/Notice";
import { SettingsPage } from "../SettingsPage";

export function UnknownConnectorScreen({ id }: { id: string }) {
  return (
    <SettingsPage title="Connector" testID="screen-connector-unknown">
      <Notice kind="info" testID="connector-unknown">
        There is no connector called “{id}”. The connectors are Google Drive, Nextcloud, Mail and MCP servers.
      </Notice>
      <Button kind="secondary" label="All connectors" onPress={() => router.replace("/settings/connectors")} testID="connector-unknown-back" />
    </SettingsPage>
  );
}
