// More → Connectors (the website's Connectors page): one card per connector,
// grouped as the website groups them (Files: Google Drive and Nextcloud;
// Mail: every mailbox, JMAP, IMAP or Microsoft; Web: Exa, Tavily and
// Browserbase, built in, each saying whose key is used; Tools: the person's
// MCP servers). Each card is its icon, its name, one status line and one mark:
// Connect when nothing is connected, else where it stands (Off, "N of M
// on", Needs reconnect, a sync running or failed). A connector the server
// has not set up (Google Drive or Nextcloud without their apps) is left out
// unless something is already connected through it. Every connection is the
// account's own, with one Enabled switch each on its page.
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";

import { Card } from "../../../ui/Card";
import { Field } from "../../../ui/Field";
import { Icon, type IconName } from "../../../ui/Icon";
import { Pill } from "../../../ui/Pill";
import { Empty } from "../../../ui/Problem";
import { Section } from "../../../ui/Section";
import { Text } from "../../../ui/Text";
import { makeStyles, useTheme } from "../../../ui/theme/ThemeProvider";
import { space } from "../../../ui/theme/tokens";
import type { ConnectorRow, WebKey } from "../api";
import { useConnectors, useDriveConnection, useEmailAccounts, useJmapAccounts, useMcpServers, useNextcloudConnection, useWebKeys } from "../queries";
import { connectorRowMark, groupConnectorsByType, rowDestination, type ConnectorTypeRow } from "../rules";
import { SettingsPage } from "../SettingsPage";
import { itemsOf, useInbox } from "../../inbox/inboxQueries";
import { useAccountScope } from "../account";
import { connectorHealth, indexingStatusByConnector } from "./connectorHealth";
import { connectorAccountsHref, connectorHref, type ConnectorPage } from "./connectorPages";
import { mailCount } from "./mailboxes";
import { WEB_KEY_INFO, WEB_KEY_PROVIDERS, webKeyLine } from "./webKeys";

export type ConnectorGroup = "Files" | "Mail" | "Web" | "Tools";

/** One card: what it shows and where it goes. */
export type ConnectorEntry = {
  page: ConnectorPage;
  group: ConnectorGroup;
  title: string;
  icon: IconName;
  /** The one line under the name: whose it is, how many, or what it does when none. */
  line: string;
  connected: boolean;
  /** The mark at the end of a connected card (Off, "1 of 2 on"), or null. */
  mark: string | null;
  /** Something the person must act on, which colours the line. */
  attention: "warning" | "danger" | null;
  /** Several connections of one kind open their list rather than the page. */
  opensAccounts: string | null;
  /** The mark on a card with nothing connected: Connect, or Set up for a key. */
  idleAction?: string;
};

type Health = ReturnType<typeof connectorHealth>;

/** What a connected type's line adds about itself: reconnect first, then its indexing. */
function attentionOf(row: ConnectorTypeRow<ConnectorRow> | undefined, health: Health | undefined): { text: string; tone: "warning" | "danger" } | null {
  if (row?.connectors.some((c) => c.config?.auth_expired === true)) return { text: "Needs reconnect", tone: "warning" };
  if (health?.health === "syncing") return null;
  if (health?.health === "failed") return { text: health.errorMessage ? `Sync failed: ${health.errorMessage}` : "Sync failed", tone: "danger" };
  return null;
}

/**
 * Every card, in the website's order, before the search. Pure, so the rules
 * (what is hidden, what each line says) are tested without the screen.
 */
export function connectorEntries(input: {
  rows: ConnectorTypeRow<ConnectorRow>[];
  health: (row: ConnectorTypeRow<ConnectorRow>) => Health;
  drive?: { configured?: boolean; connector_id?: number | null; needs_reconnect?: boolean; account_email?: string | null };
  nextcloud?: { configured?: boolean; connector_id?: number | null; needs_reconnect?: boolean; account?: { display_name: string } | null };
  mailboxCount: number;
  mailNeedsReconnect: boolean;
  mcpCount: number;
  /** Exa, Tavily and Browserbase as GET /api/v1/connectors/web-search lists them; none while it loads. */
  webKeys?: WebKey[];
}): ConnectorEntry[] {
  const row = (type: string) => input.rows.find((r) => r.type === type);
  const entry = (page: ConnectorPage, group: ConnectorGroup, title: string, icon: IconName, type: string, connected: boolean, connectedLine: string | undefined, idleLine: string): ConnectorEntry => {
    const r = row(type);
    const health = r ? input.health(r) : undefined;
    const attention = connected ? attentionOf(r, health) : null;
    const syncing = connected && health?.health === "syncing";
    return {
      page,
      group,
      title,
      icon,
      connected,
      line: attention?.text ?? (syncing ? "Syncing…" : connected ? (connectedLine ?? "Connected") : idleLine),
      mark: r && connected ? connectorRowMark(r) : null,
      attention: attention?.tone ?? null,
      opensAccounts: r && rowDestination(r) === "accounts" ? type : null,
    };
  };
  const out: ConnectorEntry[] = [];
  const drive = input.drive;
  const driveConnected = !!drive?.connector_id;
  if (drive?.configured !== false || driveConnected) {
    const e = entry("google-drive", "Files", "Google Drive", "drive", "GOOGLE_DRIVE_CONNECTOR", driveConnected, drive?.account_email ?? undefined, "Not connected");
    out.push(drive?.needs_reconnect ? { ...e, line: "Needs reconnect", attention: "warning" } : e);
  }
  const nextcloud = input.nextcloud;
  const nextcloudConnected = !!nextcloud?.connector_id;
  if (nextcloud?.configured !== false || nextcloudConnected) {
    const e = entry("nextcloud", "Files", "Hearth (WebDAV) connection", "cloud", "NEXTCLOUD_CONNECTOR", nextcloudConnected, nextcloud?.account?.display_name, "Not connected");
    out.push(nextcloud?.needs_reconnect ? { ...e, line: "Needs reconnect", attention: "warning" } : e);
  }
  // Mail is one card for every mailbox, however each connects; it opens the Mail page, never a connection's.
  const mail = entry("mail", "Mail", "Mailboxes", "mail", "EMAIL_IMAP_CONNECTOR", input.mailboxCount > 0, mailCount(input.mailboxCount), "JMAP or IMAP");
  out.push({ ...mail, opensAccounts: null, ...(input.mailNeedsReconnect ? { line: "A mailbox needs reconnecting", attention: "warning" as const } : {}) });
  for (const provider of WEB_KEY_PROVIDERS) {
    const key = input.webKeys?.find((r) => r.provider === provider);
    if (!key) continue;
    const info = WEB_KEY_INFO[provider];
    out.push({ page: provider, group: "Web", title: info.title, icon: info.icon, line: webKeyLine(key), connected: key.uses !== null, mark: null, attention: null, opensAccounts: null, idleAction: "Set up" });
  }
  out.push({
    page: "mcp",
    group: "Tools",
    title: "MCP servers",
    icon: "server",
    connected: input.mcpCount > 0,
    line: input.mcpCount ? (input.mcpCount === 1 ? "1 server" : `${input.mcpCount} servers`) : "Any MCP server; its tools join chat",
    mark: null,
    attention: null,
    opensAccounts: null,
  });
  return out;
}

const GROUPS: ConnectorGroup[] = ["Files", "Mail", "Web", "Tools"];

export function ConnectorsScreen() {
  const st = useStyles();
  const [search, setSearch] = useState("");
  const connectors = useConnectors();
  const drive = useDriveConnection();
  const nextcloud = useNextcloudConnection();
  const imap = useEmailAccounts();
  const jmap = useJmapAccounts();
  const mcp = useMcpServers();
  const webKeys = useWebKeys();
  const rows = groupConnectorsByType(connectors.data ?? []);
  // Each type's indexing (syncing, failed) from the status inbox, as the website's Connectors page reads it.
  const { accountId } = useAccountScope();
  const status = useInbox({ accountId });
  const statuses = useMemo(() => indexingStatusByConnector(itemsOf(status.data)), [status.data]);
  const mailboxList = [...(imap.data ?? []), ...(jmap.data ?? [])];
  const entries = connectorEntries({
    rows,
    health: (row) => connectorHealth(row.connectors.map((c) => c.id), statuses),
    drive: drive.data,
    nextcloud: nextcloud.data,
    mailboxCount: mailboxList.length,
    mailNeedsReconnect: mailboxList.some((m) => m.needs_reconnect === true),
    mcpCount: mcp.data?.length ?? 0,
    webKeys: webKeys.data,
  });
  const q = search.trim().toLowerCase();
  // The search reads a card's group too, so "mail" or "files" finds the cards under it.
  const shown = entries.filter((e) => !q || [e.title, e.line, e.group].some((text) => text.toLowerCase().includes(q)));
  return (
    <SettingsPage
      title="Connectors"
      testID="screen-settings-connectors"
      error={connectors.error}
      onRetry={() => void connectors.refetch()}
      loading={connectors.isPending && !connectors.data}
      onRefresh={() => Promise.all([connectors.refetch(), drive.refetch(), nextcloud.refetch(), imap.refetch(), jmap.refetch(), mcp.refetch(), webKeys.refetch()])}
      keyboard
      fallback="Failed to load connectors"
    >
      <Field label="Search connectors" placeholder="Search" value={search} onChangeText={setSearch} autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" testID="connectors-search" />
      {shown.length ? (
        GROUPS.map((group) => {
          const cards = shown.filter((e) => e.group === group);
          if (!cards.length) return null;
          return (
            <Section key={group} title={group} testID={`connectors-group-${group.toLowerCase()}`}>
              {cards.map((entry) => (
                <ConnectorCard key={entry.page} entry={entry} />
              ))}
            </Section>
          );
        })
      ) : (
        <Empty testID="connectors-none">No connectors found</Empty>
      )}
      <View style={st.spacer} />
    </SettingsPage>
  );
}

function ConnectorCard({ entry }: { entry: ConnectorEntry }) {
  const st = useStyles();
  const { colors } = useTheme();
  const open = () => router.push(entry.opensAccounts ? connectorAccountsHref(entry.opensAccounts) : connectorHref(entry.page));
  return (
    <Card onPress={open} label={[entry.title, entry.line, entry.mark, entry.connected ? null : (entry.idleAction ?? "Connect")].filter(Boolean).join(", ")} testID={`connectors-catalog-${entry.page}`}>
      <View style={st.row}>
        <View style={[st.icon, entry.connected && st.iconOn]}>
          <Icon name={entry.icon} size={22} color={entry.connected ? colors.brandText : colors.fg} />
        </View>
        <View style={st.text}>
          <Text variant="label" numberOfLines={1}>
            {entry.title}
          </Text>
          <Text variant="caption" tone={entry.attention ?? "muted"} numberOfLines={1} testID={`connectors-catalog-${entry.page}-line`}>
            {entry.line}
          </Text>
        </View>
        {entry.connected ? (
          <>
            {entry.mark ? (
              <Text variant="caption" tone="muted" testID={`connectors-catalog-${entry.page}-mark`}>
                {entry.mark}
              </Text>
            ) : null}
            <Icon name="forward" size={18} color={colors.mutedFg} />
          </>
        ) : (
          <Pill label={entry.idleAction ?? "Connect"} tone="brand" />
        )}
      </View>
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  icon: { width: 44, height: 44, borderRadius: 10, backgroundColor: c.muted, alignItems: "center", justifyContent: "center" },
  // A connected kind's tile in a faint brand tint (12% alpha over the hex), so what is connected reads at a glance.
  iconOn: { backgroundColor: `${c.brand}1F` },
  text: { flex: 1, minWidth: 0, gap: 2 },
  spacer: { height: space[2] },
}));
