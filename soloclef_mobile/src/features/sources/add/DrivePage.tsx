// Google Drive (the web's connector tab, Drive part): this person's own
// Drive connection, and Pick files in Google Drive, which
// runs Google's Picker in the browser sheet through the one hand-off
// (drive/driveHandoff.ts) and comes back with how many were imported. Not
// connected, or needing reconnecting: Connectors on the website (the app's
// own Drive connector page, /settings/connectors, connects through the
// hand-off once backend B10 is deployed, and until then sends to the website
// too). If the Picker fails in the phone's browser sheet (spike S9, on a
// phone): Import from Drive on the website.
import { useQuery } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import { View } from "react-native";

import { accountKey } from "../../../lib/api/queryKeys";
import { websiteUrl } from "../../../lib/api/server";
import { YOUR_SERVER } from "../../../lib/appName/appName";
import { sheets } from "../../../ui/sheets/sheetQueue";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { gutter, radius, space } from "../../../ui/theme/tokens";
import { useDelayedFlag } from "../../../ui/useDelayedFlag";
import { sourcesApi } from "../api";
import type { Scope } from "../sourceQueries";

export function useDriveConnection(scope: Scope) {
  return useQuery({
    queryKey: accountKey(scope.accountId, "google-drive-connection"),
    queryFn: () => sourcesApi.driveConnection(),
    staleTime: 60_000,
    retry: false,
  });
}

export function DrivePage({ scope, onPick }: { scope: Scope; onPick: () => void }) {
  const st = useStyles();
  const { colors } = useTheme();
  const connection = useDriveConnection(scope);
  const slow = useDelayedFlag(connection.isPending);
  const c = connection.data;
  const usable = !!c && c.connector_id != null && !c.needs_reconnect;
  const connectorsPage = websiteUrl("/dashboard/settings/connectors");
  const openWebsite = (url: string) => sheets.whenClear(() => void WebBrowser.openBrowserAsync(url).catch(() => {}));

  return (
    <View style={st.body}>
      <View style={st.state}>
        <Icon name="drive" size={20} color={colors.mutedFg} />
        <View style={st.stateText}>
          {connection.isPending ? (
            slow ? <Text tone="muted">Checking your Google Drive connection…</Text> : null
          ) : connection.error ? (
            <Text tone="danger">Couldn’t check your Google Drive connection. {connection.error.message}</Text>
          ) : !c?.configured ? (
            <Text tone="muted" testID="drive-not-configured">
              Google Drive isn’t set up on this server{c?.missing?.length ? ` (missing: ${c.missing.join(", ")})` : ""}.
            </Text>
          ) : c.connector_id == null ? (
            <Text tone="muted" testID="drive-not-connected">
              Your Google Drive isn’t connected yet.
            </Text>
          ) : c.needs_reconnect ? (
            <Text tone="warning" testID="drive-reconnect">
              Google Drive needs reconnecting{c.account_email ? ` (${c.account_email})` : ""}.
            </Text>
          ) : (
            <Text testID="drive-connected">Connected{c.account_email ? ` as ${c.account_email}` : ""}.</Text>
          )}
        </View>
      </View>
      {usable ? (
        <>
          <Text variant="small" tone="muted">
            Pick files in Google’s own picker; only what you pick is shared with {YOUR_SERVER}. Each is imported once and linked to this notebook.
          </Text>
          <Button icon="drive" label="Pick files in Google Drive" onPress={onPick} testID="drive-pick" />
        </>
      ) : c?.configured ? (
        <Button kind="secondary" icon="openOutside" label={c.connector_id == null ? "Connect Google Drive on the website" : "Reconnect Google Drive on the website"} onPress={() => openWebsite(connectorsPage)} testID="drive-connect-web" />
      ) : null}
      <Button kind="ghost" icon="openOutside" label="Import from Drive on the website" onPress={() => openWebsite(websiteUrl(`/dashboard/notebooks/${scope.notebookId}`))} testID="drive-website" />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  body: { padding: gutter, gap: space[3] },
  state: { flexDirection: "row", alignItems: "flex-start", gap: space[2], padding: space[3], borderRadius: radius.md, backgroundColor: c.panel },
  stateText: { flex: 1, minWidth: 0 },
}));
