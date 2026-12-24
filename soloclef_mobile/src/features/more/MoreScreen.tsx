// More (plan §1): the account's settings (the website's one settings shell:
// connectors, models, instructions, prompts, memory, the activity log and
// public links), yours (with the signed-in devices, the phone's extras), the
// server this app signs in to (with Change server, features/server), Help,
// and Sign out. Admin shows only to the server's administrators (superusers).
// Nothing here buys anything (decision 11). Privacy opens the app's own
// privacy policy (APP_PRIVACY_URL), and the row under it the chosen server's.
import Constants from "expo-constants";
import { router, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ScrollView } from "react-native";

import { serverHost, useServerUrl, websiteUrl } from "../../lib/api/server";
import { APP_NAME } from "../../lib/appName/appName";
import { sheets } from "../../ui/sheets/sheetQueue";
import { Header } from "../../ui/Header";
import type { IconName } from "../../ui/Icon";
import { ListRow, ListSection } from "../../ui/ListRow";
import { Screen } from "../../ui/Screen";
import { Text } from "../../ui/Text";
import { makeStyles } from "../../ui/theme/ThemeProvider";
import { space } from "../../ui/theme/tokens";
import { useColumn } from "../../ui/layout/useWide";
import { openSheet } from "../sheets/catalog";
import { useMe } from "../settings/account";
import { useRefused } from "../sync/useRefused";

type Row = { label: string; icon: IconName; href: Href; detail?: string };

/**
 * The app's own privacy policy (App Store guideline 5.1.1(i): reachable inside
 * the app), from its publisher: the same for everyone, whichever server the
 * app is set to, so it is a fixed address and never follows Change server.
 * What a server does with the data is that server's own policy, the row
 * below it (websiteUrl("/privacy")). The store kit's Privacy Policy URL is
 * this address too (soloclef-store/SUBMIT.md).
 */
export const APP_PRIVACY_URL = "https://notes.danvics.com/privacy/app";

// The website's settings, in its order: everything here is the account's own.
const SETTINGS: Row[] = [
  { label: "Connectors", icon: "connector", href: "/settings/connectors" },
  // The web lists automations under its settings; here the row opens the Automations tab itself (plan §2.6).
  { label: "Automations", icon: "automations", href: "/automations" },
  { label: "Models", icon: "model", href: "/settings/models" },
  { label: "System instructions", icon: "document", href: "/settings/instructions" },
  { label: "Prompts", icon: "chat", href: "/you/prompts" },
  { label: "Memory", icon: "memory", href: "/you/memory" },
  { label: "Activity log", icon: "activity", href: "/settings/activity" },
  { label: "Public links", icon: "globe", href: "/settings/public-links" },
];

const YOU: Row[] = [
  { label: "Profile", icon: "user", href: "/you/profile" },
  { label: "Appearance", icon: "palette", href: "/you/appearance" },
  { label: "Notifications", icon: "bell", href: "/you/notifications" },
  { label: "API access", icon: "key", href: "/you/api-access" },
  { label: "Connect your agent", icon: "agent", href: "/you/connect-agent" },
  { label: "Signed-in devices", icon: "phone", href: "/you/devices" },
  { label: "Offline and storage", icon: "offline", href: "/you/offline" },
  { label: "App lock", icon: "lock", href: "/you/app-lock" },
];

const slug = (label: string) => label.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "");

export function MoreScreen() {
  const st = useStyles();
  const column = useColumn();
  const me = useMe();
  const notSaved = useRefused();
  const admin = me.data?.is_superuser === true;
  const server = useServerUrl();
  const open = (url: string) => sheets.whenClear(() => void WebBrowser.openBrowserAsync(url).catch(() => {}));
  const browse = (path: string) => open(websiteUrl(path));
  return (
    <Screen testID="screen-more">
      <Header large title="More" />
      <ScrollView contentContainerStyle={[st.body, column]}>
        {me.data ? (
          <Text variant="small" tone="muted" style={st.account} testID="more-account">
            Signed in as {me.data.email}
          </Text>
        ) : null}
        {notSaved.length ? (
          <ListSection title="On this phone">
            <ListRow icon="warning" label="Not saved" detail={String(notSaved.length)} onPress={() => router.push("/you/not-saved")} testID="more-not-saved" />
          </ListSection>
        ) : null}
        <ListSection title="Settings">
          {SETTINGS.map((row) => (
            <ListRow key={row.label} icon={row.icon} label={row.label} onPress={() => router.push(row.href)} testID={`more-settings-${slug(row.label)}`} />
          ))}
        </ListSection>
        <ListSection title="You">
          {YOU.map((row) => (
            <ListRow key={row.label} icon={row.icon} label={row.label} onPress={() => router.push(row.href)} testID={`more-you-${slug(row.label)}`} />
          ))}
        </ListSection>
        <ListSection title="Server">
          <ListRow icon="server" label={serverHost(server)} detail="Change server" onPress={() => openSheet("change-server")} testID="more-server" />
        </ListSection>
        <ListSection title="Help">
          <ListRow icon="help" label="Help and docs" onPress={() => router.push("/help")} testID="more-help" />
          <ListRow icon="mail" label="Report an issue" onPress={() => router.push("/help/report")} testID="more-report" />
          <ListRow icon="shield" label="Privacy" chevron={false} onPress={() => open(APP_PRIVACY_URL)} testID="more-privacy" />
          <ListRow icon="shield" label="This server's privacy policy" chevron={false} onPress={() => browse("/privacy")} testID="more-server-privacy" />
          <ListRow icon="document" label="Terms" chevron={false} onPress={() => browse("/terms")} testID="more-terms" />
        </ListSection>
        {admin ? (
          <ListSection title="Admin">
            <ListRow icon="shield" label="Admin" onPress={() => router.push("/admin")} testID="more-admin" />
          </ListSection>
        ) : null}
        <ListSection>
          <ListRow icon="signOut" label="Sign out" danger chevron={false} onPress={() => openSheet("sign-out")} testID="more-sign-out" />
        </ListSection>
        <Text variant="caption" tone="muted" style={st.version} testID="more-version">
          {APP_NAME} {Constants.expoConfig?.version ?? ""}
        </Text>
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  body: { paddingBottom: space[8] },
  account: { paddingHorizontal: space[4], paddingTop: space[3] },
  version: { textAlign: "center", paddingTop: space[5] },
}));
